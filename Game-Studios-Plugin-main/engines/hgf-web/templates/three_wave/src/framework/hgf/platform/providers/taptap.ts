/**
 * TapTap 小游戏广告渠道。
 *
 * SDK 由 TapTap 容器注入到 `window.tap`，不在生产构建里加载第三方脚本。
 * 接入契约参考 TapTap 小游戏常见 API：`createRewardedVideoAd({adUnitId})`，
 * `load()` / `show()` 返回 Promise，`onClose(result.isEnded === true)` 才发奖。
 */

import type { AdOutcome, AdResult, AdsPort } from '../ads';

const DEFAULT_TIMEOUT_MS = 180_000;

type RewardedAd = {
    load?: () => Promise<unknown>;
    show?: () => Promise<unknown>;
    onClose?: (callback: (result: unknown) => void) => void;
};

type TapGlobal = {
    createRewardedVideoAd?: (options: { adUnitId: string }) => RewardedAd | null | undefined;
};

export type TapTapAdsOptions = {
    /** TapTap 开放平台分配的激励视频广告位 ID */
    adUnitId: string;
    /** 单条广告最长等待时间；超时按 timeout 处理 */
    timeoutMs?: number;
};

function isEnded(raw: unknown): boolean {
    if (typeof raw === 'boolean') return raw;
    if (!raw || typeof raw !== 'object') return false;
    const value = raw as { isEnded?: unknown; rewarded?: unknown; completed?: unknown };
    return value.isEnded === true || value.rewarded === true || value.completed === true;
}

/**
 * TapTap 激励视频 Provider。
 *
 * `isAvailable()` 是同步的，只检查桥是否存在；`probe()` 可额外验证 SDK 能创建广告实例。
 */
export class TapTapAds implements AdsPort {
    private readonly adUnitId: string;
    private readonly timeoutMs: number;
    private ad: RewardedAd | null = null;

    constructor(options: TapTapAdsOptions) {
        this.adUnitId = options.adUnitId;
        this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    }

    isAvailable(): boolean {
        return this.getTap()?.createRewardedVideoAd !== undefined;
    }

    /** 预热广告实例，UI 启动时调用；失败只返回 false，不抛错 */
    async probe(): Promise<boolean> {
        try {
            return this.ensureAd() !== null;
        } catch {
            return false;
        }
    }

    async showRewarded(requestId: string): Promise<AdResult> {
        const outcome = await this.show();
        return { requestId, outcome, raw: { provider: 'taptap', adUnitId: this.adUnitId, outcome } };
    }

    private getTap(): TapGlobal | null {
        if (typeof window === 'undefined') return null;
        return (window as unknown as { tap?: TapGlobal }).tap ?? null;
    }

    private ensureAd(): RewardedAd | null {
        if (this.ad) return this.ad;
        const create = this.getTap()?.createRewardedVideoAd;
        if (!create) return null;
        const ad = create({ adUnitId: this.adUnitId });
        if (!ad || typeof ad.show !== 'function') return null;
        this.ad = ad;
        return ad;
    }

    private show(): Promise<AdOutcome> {
        const ad = this.ensureAd();
        if (!ad || typeof ad.show !== 'function') return Promise.resolve('unavailable');
        if (typeof ad.load !== 'function') return Promise.resolve('unavailable');

        return new Promise<AdOutcome>((resolve) => {
            let settled = false;
            const finish = (outcome: AdOutcome): void => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timer);
                resolve(outcome);
            };
            const timer = window.setTimeout(() => finish('timeout'), this.timeoutMs);
            if (typeof ad.onClose === 'function') {
                ad.onClose((raw) => finish(isEnded(raw) ? 'completed' : 'skipped'));
            }
            void ad.load?.().catch(() => undefined);
            void Promise.resolve()
                .then(() => ad.show?.())
                .catch(() => ad.load?.().then(() => ad.show?.()))
                .catch(() => finish('failed'));
        });
    }
}
