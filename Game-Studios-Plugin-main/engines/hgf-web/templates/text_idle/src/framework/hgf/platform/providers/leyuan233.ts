/**
 * 233 乐园渠道（H5 内购 + 激励视频）—— 真实 SDK 对接。
 *
 * 两个 SDK 是**两回事**，都要懒加载：
 *   广告  MetaH5Ad  ← https://cdn.233xyx.com/h5ad/metah5ad_v1.min.js  （普通 script）
 *   内购  H5MetaApi ← https://wstatic-01-ali.233leyuan.com/common/h5API/mta-h5-api.js
 *                     （**必须是 type="module"**，否则顶层代码不执行、window 上不挂）
 *
 * 铁律回顾（framework/platform/ads.ts · iap.ts 已实现，渠道层不得绕过）：
 *   - 广告发奖必须走 RewardGate.claim()（按 requestId 幂等）
 *   - 内购发货必须走 deliverOnce()（按订单号幂等），只看数字 0/8/9/10
 *   - 广告终态：status=4 才是奖励态；0/3 是过程态，必须继续等；1/2/-1 是终态（不发奖）
 *   - pay 的 resolve 可能是数字，也可能是 { code }；字符串 "0" 一律视为未知
 *
 * 配置从构造参数注入（appKey / cpId 由 app 层决定，不同游戏不同），
 * 本文件不写死任何游戏标识。
 */

import type { AdsPort, AdResult, AdOutcome } from '../ads';
import type { IapPort, IapResult, Product, IapResultCode } from '../iap';

// ---------------------------------------------------------------- SDK 加载

const AD_SDK_URL = 'https://cdn.233xyx.com/h5ad/metah5ad_v1.min.js';
const IAP_SDK_URL = 'https://wstatic-01-ali.233leyuan.com/common/h5API/mta-h5-api.js';

const pending = new Map<string, Promise<void>>();

/** 注入 <script>，`type="module"` 用于 mta-h5-api（ES module）。 */
function loadScript(url: string, asModule: boolean, timeoutMs = 15_000): Promise<void> {
    const key = `${asModule ? 'm:' : 's:'}${url}`;
    const cached = pending.get(key);
    if (cached) return cached;

    const task = new Promise<void>((resolve, reject) => {
        if (typeof document === 'undefined') {
            reject(new Error(`当前环境没有 document，无法加载 ${url}`));
            return;
        }
        // 已注入过就不再注入（容器可能预置）
        const scripts = document.getElementsByTagName('script');
        for (let i = 0; i < scripts.length; i++) {
            if ((scripts[i].src || '').startsWith(url)) {
                resolve();
                return;
            }
        }
        const el = document.createElement('script');
        el.src = url;
        el.async = true;
        if (asModule) el.type = 'module';
        const timer = window.setTimeout(() => reject(new Error(`加载超时: ${url}`)), timeoutMs);
        el.onload = () => {
            window.clearTimeout(timer);
            resolve();
        };
        el.onerror = () => {
            window.clearTimeout(timer);
            reject(new Error(`加载失败: ${url}`));
        };
        document.head.appendChild(el);
    });

    pending.set(key, task);
    task.catch(() => pending.delete(key));
    return task;
}

/** module 脚本 onload 后，window 上的对象可能还要等一拍才挂上（真机实测可能超过 1s）。 */
async function waitForGlobal<T>(read: () => T | undefined, tries = 50): Promise<T | undefined> {
    let value = read();
    for (let i = 0; i < tries && !value; i++) {
        await new Promise((r) => setTimeout(r, 100));
        value = read();
    }
    return value;
}

type AnyRecord = Record<string, unknown>;

function globalOf(name: string): AnyRecord | undefined {
    if (typeof window === 'undefined') return undefined;
    const value = (window as unknown as Record<string, unknown>)[name];
    return value && typeof value === 'object' ? (value as AnyRecord) : undefined;
}

/**
 * SDK 内部会调用 logBlue/logGreen/logRed/logYellow；容器里缺失时会抛
 * `logBlue is not defined`，直接中断广告生命周期。只补缺失的实现，不覆盖已有实现。
 */
function installGlobalLogFallback(): void {
    if (typeof window === 'undefined') return;
    const names = ['logBlue', 'logGreen', 'logRed', 'logYellow'] as const;
    for (const name of names) {
        const scope = window as unknown as Record<string, unknown>;
        if (typeof scope[name] !== 'function') {
            scope[name] = (...args: unknown[]) => { console.debug(`[MetaH5Ad:${name}]`, ...args); };
        }
    }
}

// ---------------------------------------------------------------- 广告

function toNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

/** 把任意回调值转成日志字符串，JSON.stringify 失败时退回 String。 */
function describe(raw: unknown): string {
    try {
        return typeof raw === 'string' ? raw : JSON.stringify(raw) ?? String(raw);
    } catch {
        return String(raw);
    }
}

function parseMaybeJson(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

/**
 * 真机 H5 桥会返回 `{ response: "{\"code\":0,\"data\":...}" }`；
 * 普通浏览器 / 部分容器直接返回对象。这里只拆 `response` 外壳，最多 5 层。
 */
function unwrapSdkEnvelope(raw: unknown, depth = 0): unknown {
    if (depth >= 5) return raw;
    const parsed = parseMaybeJson(raw);
    if (parsed && typeof parsed === 'object' && 'response' in parsed) {
        return unwrapSdkEnvelope((parsed as AnyRecord).response, depth + 1);
    }
    return parsed;
}

export type NormalizedAdResult = {
    /** SDK API 调用码：0 成功；非 0 视为调用失败 */
    code: number | null;
    /** 广告状态：4 奖励、0/3 过程态、1/2/5 跳过、-1 失败 */
    status: number | null;
    message: string;
    /** 兼容部分容器直接给 rewarded/reward/completed=true */
    isRewarded: boolean;
};

/**
 * 233 广告回调归一：兼容对象 / 数字 / JSON 字符串 / `{ response }` 外壳。
 *
 * 官方结构：
 *   isAdSupport → `{ code: 0, data: 1 }`
 *   showAd      → `{ code: 0, data: { status } }` 或 `{ code: 0, data: status }`
 *
 * 注意：不能把 `data: 1` 当成 status=1；isAdSupport 的 1 表示“支持”，
 * showAd 的 1 表示“用户关闭”。两者必须用不同的解析入口。
 */
export function normalizeAdResult(raw: unknown): NormalizedAdResult {
    const result = unwrapSdkEnvelope(raw);
    if (result === null || result === undefined) {
        return { code: null, status: null, message: '', isRewarded: false };
    }
    if (typeof result === 'number') {
        return { code: 0, status: result, message: '', isRewarded: result === 4 };
    }
    if (typeof result !== 'object') {
        return { code: null, status: null, message: String(result), isRewarded: false };
    }

    const obj = result as AnyRecord;
    const data = obj.data;
    const dataIsObject = data !== null && typeof data === 'object';
    const code = toNumber(obj.code ?? obj.errCode);
    const rawStatus = dataIsObject
        ? (data as AnyRecord).status ?? (data as AnyRecord).rewardStatus ?? (data as AnyRecord).state
        : data ?? obj.status ?? obj.rewardStatus ?? obj.state;
    const status = toNumber(rawStatus);
    const message = String(
        obj.message ?? obj.msg ?? (dataIsObject ? (data as AnyRecord).message : '') ?? '',
    );
    const explicitReward = Boolean(
        obj.rewarded === true || obj.reward === true || obj.completed === true
        || (dataIsObject && (
            (data as AnyRecord).rewarded === true
            || (data as AnyRecord).reward === true
            || (data as AnyRecord).completed === true
        )),
    );
    return { code, status, message, isRewarded: status === 4 || explicitReward };
}

/**
 * `isAdSupport` 回包是否表示支持。
 * 官方成功结构：`{ code: 0, data: 1 }`；兼容 `data: true` 与 `data: { status|support: 1 }`。
 */
export function isAdSupportPayload(raw: unknown): boolean {
    const result = unwrapSdkEnvelope(raw);
    if (!result || typeof result !== 'object') return false;
    const obj = result as AnyRecord;
    const code = toNumber(obj.code ?? obj.errCode);
    if (code !== 0) return false;
    const data = obj.data;
    if (toNumber(data) === 1) return true;
    if (data && typeof data === 'object') {
        const nested = data as AnyRecord;
        return toNumber(nested.status ?? nested.support ?? nested.supported) === 1;
    }
    return false;
}

export type LeyuanAdsOptions = {
    /** 激励视频广告类型，233 平台固定为 1 */
    adType?: number;
    /** 从显示开始的总等待上限（长广告 30s，留足） */
    timeoutMs?: number;
};

/** 广告渠道诊断快照（默认隐藏的 `?monetizeDebug=1` 面板读取，不参与业务判断）。 */
export type AdsDiagnostics = {
    sdkLoaded: boolean;
    probeResult: boolean | null;
    supportRaw: unknown;
    lastShowRaw: unknown;
    lastError: string | null;
};

export class LeyuanAds implements AdsPort {
    private readonly adType: number;
    private readonly timeoutMs: number;
    private sdkReady: Promise<AnyRecord> | null = null;
    private diagnostics: AdsDiagnostics = {
        sdkLoaded: false,
        probeResult: null,
        supportRaw: null,
        lastShowRaw: null,
        lastError: null,
    };

    constructor(options: LeyuanAdsOptions = {}) {
        this.adType = options.adType ?? 1;
        this.timeoutMs = options.timeoutMs ?? 120_000;
    }

    /** 首次调用才加载 SDK；失败不缓存，允许重试。 */
    private ensureSdk(): Promise<AnyRecord> {
        installGlobalLogFallback();
        if (!this.sdkReady) {
            this.sdkReady = (async () => {
                let sdk = globalOf('MetaH5Ad');
                if (!sdk) {
                    await loadScript(AD_SDK_URL, false);
                    sdk = await waitForGlobal(() => globalOf('MetaH5Ad'));
                }
                if (!sdk) throw new Error('MetaH5Ad 已加载但不存在');
                return sdk;
            })().catch((error) => {
                this.sdkReady = null;
                this.diagnostics.lastError = error instanceof Error ? error.message : String(error);
                throw error;
            });
        }
        return this.sdkReady;
    }

    /**
     * 同步判定（UI 显隐用）。SDK 未加载时返回 false。
     * 启动时先调一次 probe() 把 SDK 拉起来，之后这里才稳定为 true。
     */
    isAvailable(): boolean {
        return typeof window !== 'undefined' && Boolean(globalOf('MetaH5Ad'));
    }

    /** 最近一次 probe / showAd 的诊断快照；只给隐藏诊断面板用。 */
    getDiagnostics(): Readonly<AdsDiagnostics> {
        return { ...this.diagnostics, sdkLoaded: this.isAvailable() };
    }

    /**
     * 主动预加载 SDK 并返回是否可用。
     * 为什么必须有这一步：isAvailable 是同步的，而 SDK 要异步加载；
     * 如果 UI 只依赖 isAvailable 决定是否画入口，就会出现「不画入口 → 永远不加载 →
     * 永远不可用」的死循环。app 启动时调一次这个，入口就能在 SDK 就绪后出现。
     */
    async probe(): Promise<boolean> {
        let sdk: AnyRecord;
        try {
            sdk = await this.ensureSdk();
        } catch {
            this.diagnostics.probeResult = false;
            return false;
        }
        if (typeof sdk.showAd !== 'function') {
            this.diagnostics.lastError = 'MetaH5Ad.showAd 不存在';
            this.diagnostics.probeResult = false;
            return false;
        }
        // 有 isAdSupport 就用它做真实填充判断；没有则退化为「对象存在即可用」
        if (typeof sdk.isAdSupport !== 'function') {
            this.diagnostics.probeResult = true;
            return true;
        }
        try {
            const raw = await new Promise<unknown>((resolve) => {
                let settled = false;
                const finish = (value: unknown) => {
                    if (settled) return;
                    settled = true;
                    window.clearTimeout(timer);
                    resolve(value);
                };
                const timer = window.setTimeout(() => finish(null), 8000);
                try {
                    (sdk.isAdSupport as (adType: number, cb: (raw: unknown) => void) => void)(this.adType, finish);
                } catch (error) {
                    finish(error);
                }
            });
            this.diagnostics.supportRaw = raw;
            const supported = isAdSupportPayload(raw);
            this.diagnostics.probeResult = supported;
            this.diagnostics.lastError = supported ? null : `isAdSupport 返回不支持: ${describe(raw)}`;
            console.info('[LeyuanAds] isAdSupport', raw, '=>', supported);
            return supported;
        } catch (error) {
            this.diagnostics.lastError = error instanceof Error ? error.message : String(error);
            this.diagnostics.probeResult = false;
            return false;
        }
    }

    async showRewarded(requestId: string): Promise<AdResult> {
        let sdk: AnyRecord;
        try {
            sdk = await this.ensureSdk();
        } catch (error) {
            return { requestId, outcome: 'unavailable', raw: error };
        }
        if (typeof sdk.showAd !== 'function') {
            return { requestId, outcome: 'unavailable' };
        }

        return new Promise<AdResult>((resolve) => {
            let settled = false;
            let last: unknown;
            const finish = (outcome: AdOutcome) => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timer);
                resolve({ requestId, outcome, raw: last });
            };
            const timer = window.setTimeout(() => finish('timeout'), this.timeoutMs);

            try {
                (sdk.showAd as (adType: number, cb: (raw: unknown) => void) => void)(this.adType, (raw: unknown) => {
                    last = raw;
                    this.diagnostics.lastShowRaw = raw;
                    const normalized = normalizeAdResult(raw);
                    console.info('[LeyuanAds] showAd', raw, '=>', normalized);
                    // SDK 调用失败：终态，不发奖
                    if (normalized.code !== null && normalized.code !== 0) { finish('failed'); return; }
                    // 4 = 奖励态（含显式 rewarded/reward/completed）
                    if (normalized.isRewarded) { finish('completed'); return; }
                    // 1 = 关闭、2 = 跳过、5 = 兼容跳过：终态，不发奖
                    if (normalized.status === 1 || normalized.status === 2 || normalized.status === 5) {
                        finish('skipped');
                        return;
                    }
                    if (normalized.status === -1) { finish('failed'); return; }
                    // 0 / 3 / 未知：过程态，继续等，交给超时兜底
                });
            } catch (error) {
                last = error;
                finish('failed');
            }
        });
    }
}

// ---------------------------------------------------------------- 内购

export type LeyuanIapOptions = {
    /** 233 创作者平台下发的客户端标识（可写前端，非密钥） */
    appKey: string;
    /** cpId / developerId */
    cpId: string;
    /** init/login 的总体超时 */
    timeoutMs?: number;
};

type PayInfo = {
    cpOrderId: string;
    productCode: string;
    productName: string;
    /** 人民币分 */
    price: number;
    cpExtra?: string;
};

/** 内购渠道诊断快照（默认隐藏的 `?monetizeDebug=1` 面板读取，不参与业务判断）。 */
export type IapDiagnostics = {
    sdkLoaded: boolean;
    ready: boolean;
    lastError: string | null;
};

export class LeyuanIap implements IapPort {
    private readonly appKey: string;
    private readonly cpId: string;
    private readonly timeoutMs: number;
    private sdkReady: Promise<AnyRecord> | null = null;
    private sequence = 0;
    private diagnostics: IapDiagnostics = { sdkLoaded: false, ready: false, lastError: null };

    constructor(options: LeyuanIapOptions) {
        this.appKey = options.appKey ?? '';
        this.cpId = options.cpId ?? '';
        this.timeoutMs = options.timeoutMs ?? 20_000;
    }

    private localOrderId(productCode: string): string {
        this.sequence += 1;
        return `h5-${productCode}-${Date.now()}-${this.sequence}`;
    }

    /**
     * 是否具备内购条件（同步，UI 显隐用）。
     * 只要有 appKey/cpId 就认为「本包支持内购」；真正的 SDK 就绪在首次购买时验证。
     * 普通网页里应传空串 → false，页面不画商店入口。
     */
    isAvailable(): boolean {
        return this.appKey.length > 0 && this.cpId.length > 0;
    }

    /** 最近一次 probe / purchase 的诊断快照；只给隐藏诊断面板用。 */
    getDiagnostics(): Readonly<IapDiagnostics> {
        return { ...this.diagnostics, sdkLoaded: Boolean(globalOf('H5MetaApi')) };
    }

    /** 商品表由游戏侧定义（productCode 是游戏自定标识，不是平台配置），这里不回传。 */
    async listProducts(): Promise<Product[]> {
        return [];
    }

    /**
     * 主动预加载 SDK 并完成 init/login，返回是否就绪。
     * 与 ads.probe 同理：isAvailable 是同步的，不先探一次就无法区分
     * 「没配标识」和「配了但 SDK 还没加载」。
     */
    async probe(): Promise<boolean> {
        if (!this.isAvailable()) {
            this.diagnostics.ready = false;
            this.diagnostics.lastError = '缺少 appKey/cpId';
            return false;
        }
        try {
            await this.ensureReady();
            this.diagnostics.ready = true;
            this.diagnostics.lastError = null;
            return true;
        } catch (error) {
            this.diagnostics.lastError = error instanceof Error ? error.message : String(error);
            console.warn('[LeyuanIap] probe 失败：', error);
            return false;
        }
    }

    /** 懒加载 → init(appKey, cpId) → login()。只用 login 建立会话，不读/不记 uid/sid。 */
    private ensureReady(): Promise<AnyRecord> {
        if (!this.sdkReady) {
            this.sdkReady = (async () => {
                let api = globalOf('H5MetaApi');
                if (!api) {
                    // mta-h5-api 是 ES module，必须 type="module"
                    await loadScript(IAP_SDK_URL, true);
                    api = await waitForGlobal(() => globalOf('H5MetaApi'));
                }
                if (!api) throw new Error('H5MetaApi 已加载但不存在');
                if (typeof api.init !== 'function' || typeof api.login !== 'function' || typeof api.pay !== 'function') {
                    throw new Error('H5MetaApi 缺少 init/login/pay');
                }
                const withTimeout = <T>(p: Promise<T> | T): Promise<T> =>
                    Promise.race([
                        Promise.resolve(p),
                        new Promise<T>((_, reject) => setTimeout(() => reject(new Error('SDK 调用超时')), this.timeoutMs)),
                    ]);
                await withTimeout(api.init(this.appKey, this.cpId) as Promise<unknown>);
                await withTimeout(api.login() as Promise<unknown>);
                return api;
            })().catch((error) => {
                this.sdkReady = null;
                this.diagnostics.lastError = error instanceof Error ? error.message : String(error);
                throw error;
            });
        }
        return this.sdkReady;
    }

    /**
     * 拉起 233 购买面板。resolve 可能是数字或 { code }；字符串一律视为未知（不发货）。
     * 商品信息（名称/价格）由 framework 的 Product 提供，这里由调用方经 setCatalog 注入。
     */
    private catalog = new Map<string, { name: string; priceFen: number }>();

    /** 注入商品元信息（名称 + 价格分），购买时据此填 payInfo。 */
    setCatalog(products: ReadonlyArray<{ id: string; name: string; priceFen: number }>): void {
        for (const p of products) this.catalog.set(p.id, { name: p.name, priceFen: p.priceFen });
    }

    async purchase(productId: string): Promise<IapResult> {
        if (!this.isAvailable()) {
            return { orderId: '', productId, resultCode: 8 };
        }
        const meta = this.catalog.get(productId);
        if (!meta) {
            // 未注入商品元信息 → 视为配置错误，不发起支付
            return { orderId: '', productId, resultCode: 8, raw: { reason: 'unknown-product' } };
        }

        let api: AnyRecord;
        try {
            api = await this.ensureReady();
        } catch (error) {
            this.diagnostics.lastError = error instanceof Error ? error.message : String(error);
            return { orderId: '', productId, resultCode: 8, raw: error };
        }

        const cpOrderId = this.localOrderId(productId);
        const payInfo: PayInfo = {
            cpOrderId,
            productCode: productId,
            productName: meta.name,
            price: meta.priceFen,
            cpExtra: '',
        };

        try {
            const raw = await (api.pay as (info: PayInfo) => Promise<unknown>)(payInfo);
            const resultCode = extractPayCode(raw);
            console.info('[LeyuanIap] pay', raw, '=>', resultCode);
            return {
                orderId: cpOrderId,
                productId,
                resultCode,
                raw,
            };
        } catch (error) {
            this.diagnostics.lastError = error instanceof Error ? error.message : String(error);
            return { orderId: cpOrderId, productId, resultCode: 9, raw: error };
        }
    }
}

/**
 * pay 结果码归一：只认数字或 `{ code: number }`；字符串/布尔/缺失一律视为未知 → 8。
 * 真机桥可能返回 `{ response: "{\"code\":0}" }`，这里只拆 `response` 外壳；
 * 顶层字符串（包括 "0"）仍按官方要求视为未知，避免把字符串误判成成功。
 */
export function extractPayCode(raw: unknown): IapResultCode {
    const unwrapped = unwrapPayEnvelope(raw);
    const value =
        typeof unwrapped === 'number'
            ? unwrapped
            : unwrapped && typeof unwrapped === 'object' && typeof (unwrapped as AnyRecord).code === 'number'
              ? (unwrapped as { code: number }).code
              : null;
    switch (value) {
        case 0: return 0;
        case 8: return 8;
        case 9: return 9;
        case 10: return 10;
        default: return 8;
    }
}

/** 只拆 pay 的 `response` 外壳；不 JSON.parse 顶层字符串。 */
function unwrapPayEnvelope(raw: unknown): unknown {
    let value = raw;
    for (let depth = 0; depth < 5; depth++) {
        if (!value || typeof value !== 'object' || !('response' in (value as AnyRecord))) break;
        const next = (value as AnyRecord).response;
        if (typeof next === 'string') {
            try {
                value = JSON.parse(next);
            } catch {
                return next;
            }
        } else {
            value = next;
        }
    }
    return value;
}
