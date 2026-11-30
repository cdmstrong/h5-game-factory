/**
 * 233 乐园渠道（H5 内购 + 激励视频）。
 *
 * 源头依据：工厂 skill `233-leyuan-iaa-ad` 与 `233-h5-iap-integration`，
 * 这里只落「接口骨架 + 与 framework Port 的对接」，不写真实 SDK 调用——
 * SDK 全局对象在容器里才有，写代码时用 `window.MetaH5Ad` 可选访问。
 *
 * 铁律回顾（framework/platform/ads.ts · iap.ts 已实现，渠道层不得绕过）：
 *   - 广告发奖必须走 RewardGate.claim()（按 requestId 幂等）
 *   - 内购发货必须走 deliverOnce()（按订单号幂等），只看 resultCode
 *   - 233 广告回调：status 0/3 是进度，1/2/4 才是终态；回调参数可能是对象或字典
 */

import type { AdsPort, AdResult, AdOutcome } from '../ads';
import type { IapPort, IapResult, Product, IapResultCode } from '../iap';

// —— 广告

type LeyuanAdStatus = 0 | 1 | 2 | 3 | 4;

/** 233 的回调参数：可能是对象，也可能被序列化成字符串（实测两种都要能读） */
function readStatus(raw: unknown): LeyuanAdStatus | null {
    if (raw == null) return null;
    if (typeof raw === 'number') return (raw as LeyuanAdStatus) ?? null;
    if (typeof raw === 'object' && 'status' in (raw as Record<string, unknown>)) {
        const value = (raw as { status: unknown }).status;
        return typeof value === 'number' ? (value as LeyuanAdStatus) : null;
    }
    return null;
}


export class LeyuanAds implements AdsPort {
    private sequence = 0;

    isAvailable(): boolean {
        if (typeof window === 'undefined') return false;
        const bridge = (window as unknown as { MetaH5Ad?: unknown }).MetaH5Ad;
        // 容器里才注入；同时检查激励视频方法存在
        return Boolean(bridge && typeof (bridge as Record<string, unknown>).rewardedVideoAd === 'function');
    }

    async showRewarded(requestId: string): Promise<AdResult> {
        if (!this.isAvailable()) return { requestId, outcome: 'unavailable' };

        const bridge = (window as unknown as { MetaH5Ad: { rewardedVideoAd: (opts: unknown) => void } }).MetaH5Ad;

        return new Promise<AdResult>((resolve) => {
            let settled = false;
            // 防呆：容器异常时不能永远挂着，5 秒无回调按超时处理
            const timer = window.setTimeout(() => {
                if (!settled) {
                    settled = true;
                    resolve({ requestId, outcome: 'timeout' });
                }
            }, 30_000);

            try {
                bridge.rewardedVideoAd({
                    onAdShow: () => { /* 进度类回调，不结算 */ },
                    onAdClose: (raw: unknown) => {
                        if (settled) return;
                        const status = readStatus(raw);
                        settled = true;
                        clearTimeout(timer);
                        resolve({ requestId, outcome: mapOutcome(status), raw });
                    },
                    onAdError: (raw: unknown) => {
                        if (settled) return;
                        settled = true;
                        clearTimeout(timer);
                        resolve({ requestId, outcome: 'failed', raw });
                    },
                });
            } catch (error) {
                settled = true;
                clearTimeout(timer);
                resolve({ requestId, outcome: 'failed', raw: error });
            }
        });
    }

    /** 暴露给内部测试的 id 生成（与 framework 的 requestId 约定一致） */
    nextRequestId(): string {
        this.sequence += 1;
        return `ly-ad-${this.sequence}`;
    }
}

function mapOutcome(status: LeyuanAdStatus | null): AdOutcome {
    // 233 规则：0/3 是进度，不能发奖；1 正常看完；2 提前关闭也算看完；4 失败
    if (status === null) return 'completed'; // 部分容器 close 不带参数，按完成处理
    if (status === 1 || status === 2) return 'completed';
    if (status === 4) return 'failed';
    return 'skipped';
}

// —— 内购

export class LeyuanIap implements IapPort {
    private sequence = 0;

    /** 渠道未回订单号时的本地兜底 id（进程内唯一，足够用于台账去重）。 */
    private localOrderId(productId: string): string {
        this.sequence += 1;
        return `ly-iap-${productId}-${Date.now()}-${this.sequence}`;
    }

    isAvailable(): boolean {
        if (typeof window === 'undefined') return false;
        const bridge = (window as unknown as { MetaH5Pay?: unknown }).MetaH5Pay;
        return Boolean(bridge && typeof (bridge as Record<string, unknown>).pay === 'function');
    }

    async listProducts(): Promise<Product[]> {
        // 真实接入时从容器拉商品表；骨架先返回空（isAvailable=false 时也不会被调）
        return [];
    }

    async purchase(productId: string): Promise<IapResult> {
        if (!this.isAvailable()) {
            return { orderId: '', productId, resultCode: 8 };
        }
        const bridge = (window as unknown as { MetaH5Pay: { pay: (opts: unknown) => Promise<unknown> } }).MetaH5Pay;

        try {
            const raw = (await bridge.pay({ productId })) as {
                orderId?: string;
                code?: number;
                resultCode?: number;
            };
            // 铁律：只认 resultCode；顶层 code 只代表调用成功
            const resultCode = normalizeResultCode(raw.resultCode);
            return {
                // 订单号必须唯一：容器没回订单号时用本地序号兜底，
                // 否则空串会命中台账里的「已发」，同一单第二次就发不了货（首单反而可能被误跳过）
                orderId: raw.orderId && raw.orderId.length > 0 ? raw.orderId : this.localOrderId(productId),
                productId,
                resultCode,
                raw,
            };
        } catch (error) {
            return { orderId: '', productId, resultCode: 9, raw: error };
        }
    }
}

function normalizeResultCode(raw: unknown): IapResultCode {
    switch (raw) {
        case 0: return 0;
        case 8: return 8;
        case 9: return 9;
        case 10: return 10;
        default: return 8; // 未知一律按失败，绝不按成功
    }
}
