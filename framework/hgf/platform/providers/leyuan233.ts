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
 *   - 广告终态：status=4 才是奖励态；0/1/2/3 是过程态，必须继续等（提前 resolve 会断掉
 *     上层弹窗与存档流程）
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

/** module 脚本 onload 后，window 上的对象可能还要等一拍才挂上。 */
async function waitForGlobal<T>(read: () => T | undefined, tries = 20): Promise<T | undefined> {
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

// ---------------------------------------------------------------- 广告

/** 233 广告回调 payload 归一：兼容对象 / 数字 / JSON 字符串（容器实测都出现过）。 */
function normalizeAdPayload(raw: unknown): { code: number | null; status: number | null } {
    let value: unknown = raw;
    if (typeof value === 'string') {
        try {
            value = JSON.parse(value);
        } catch {
            return { code: null, status: Number.isFinite(Number(value)) ? Number(value) : null };
        }
    }
    if (value == null) return { code: null, status: null };
    if (typeof value === 'number') return { code: 0, status: value };
    const obj = value as AnyRecord;
    // 有些容器把真正的数据再包一层 data
    const data = obj.data && typeof obj.data === 'object' ? (obj.data as AnyRecord) : obj;
    const code = Number(obj.code ?? obj.errCode);
    const status = Number(
        (data as AnyRecord).status ?? (data as AnyRecord).rewardStatus ?? (data as AnyRecord).state ?? data,
    );
    return {
        code: Number.isFinite(code) ? code : null,
        status: Number.isFinite(status) ? status : null,
    };
}

export type LeyuanAdsOptions = {
    /** 激励视频广告类型，233 平台固定为 1 */
    adType?: number;
    /** 从显示开始的总等待上限（长广告 30s，留足） */
    timeoutMs?: number;
};

export class LeyuanAds implements AdsPort {
    private readonly adType: number;
    private readonly timeoutMs: number;
    private sdkReady: Promise<AnyRecord> | null = null;

    constructor(options: LeyuanAdsOptions = {}) {
        this.adType = options.adType ?? 1;
        this.timeoutMs = options.timeoutMs ?? 120_000;
    }

    /** 首次调用才加载 SDK；失败不缓存，允许重试。 */
    private ensureSdk(): Promise<AnyRecord> {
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
            return false;
        }
        if (typeof sdk.showAd !== 'function') return false;
        // 有 isAdSupport 就用它做真实填充判断；没有则退化为「对象存在即可用」
        if (typeof sdk.isAdSupport !== 'function') return true;
        try {
            return await new Promise<boolean>((resolve) => {
                let settled = false;
                const finish = (value: boolean) => {
                    if (settled) return;
                    settled = true;
                    window.clearTimeout(timer);
                    resolve(value);
                };
                const timer = window.setTimeout(() => finish(false), 8000);
                try {
                    (sdk.isAdSupport as (adType: number, cb: (raw: unknown) => void) => void)(this.adType, (raw: unknown) => {
                        const { code, status } = normalizeAdPayload(raw);
                        finish(code === 0 && status === 1);
                    });
                } catch {
                    finish(false);
                }
            });
        } catch {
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
                    const { status } = normalizeAdPayload(raw);
                    // 4 = 奖励态；0/1/2/3 是过程态，继续等
                    if (status === 4) finish('completed');
                    else if (status === 5) finish('skipped');
                    // 其它（含 null）保持等待，交给超时兜底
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

export class LeyuanIap implements IapPort {
    private readonly appKey: string;
    private readonly cpId: string;
    private readonly timeoutMs: number;
    private sdkReady: Promise<AnyRecord> | null = null;
    private sequence = 0;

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
        if (!this.isAvailable()) return false;
        try {
            await this.ensureReady();
            return true;
        } catch {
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
            return {
                orderId: cpOrderId,
                productId,
                resultCode: extractPayCode(raw),
                raw,
            };
        } catch (error) {
            return { orderId: cpOrderId, productId, resultCode: 9, raw: error };
        }
    }
}

/** pay 结果码归一：只认数字；字符串/布尔/缺失一律视为未知 → 8（失败，不发货）。 */
function extractPayCode(raw: unknown): IapResultCode {
    const value =
        typeof raw === 'number'
            ? raw
            : raw && typeof raw === 'object' && typeof (raw as AnyRecord).code === 'number'
              ? (raw as { code: number }).code
              : null;
    switch (value) {
        case 0: return 0;
        case 8: return 8;
        case 9: return 9;
        case 10: return 10;
        default: return 8;
    }
}
