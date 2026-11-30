/**
 * 广告 Port。
 *
 * 铁律（来自 gf-factory，写进 AGENTS.md）：
 *   - 奖励必须**幂等**发放：按 requestId 去重，不看 `result.success`
 *   - 次数限制存 `ad-limits`，**不进存档**
 *   - 不可播就不画入口
 */

export type AdOutcome = 'completed' | 'skipped' | 'failed' | 'unavailable' | 'timeout';

export type AdResult = {
    requestId: string;
    outcome: AdOutcome;
    /** 渠道原始返回，便于排查；业务不依赖它 */
    raw?: unknown;
};

export interface AdsPort {
    /** 当前渠道是否可用（决定要不要画入口） */
    isAvailable(): boolean;
    /** 展示激励视频。永不 reject，用 outcome 表达失败 */
    showRewarded(requestId: string): Promise<AdResult>;
}

export type AdLimits = Record<string, { used: number; day: string }>;

/**
 * 广告奖励的幂等闸门。
 *
 * 用法：
 * ```ts
 * const granted = await gate.claim(result, () => state.do_grantAdReward());
 * ```
 * 同一个 requestId 第二次调用直接返回 false。
 */
export class RewardGate {
    private readonly claimed = new Set<string>();

    claim(result: AdResult, grant: () => void): boolean {
        if (result.outcome !== 'completed') return false;
        if (this.claimed.has(result.requestId)) return false;
        this.claimed.add(result.requestId);
        grant();
        return true;
    }

    hasClaimed(requestId: string): boolean {
        return this.claimed.has(requestId);
    }

    reset(): void {
        this.claimed.clear();
    }
}

/** 每天次数限制，日期用本地 YYYY-MM-DD */
export function todayKey(nowMs: number = Date.now()): string {
    const d = new Date(nowMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function remainingToday(limits: AdLimits, slot: string, cap: number, nowMs: number = Date.now()): number {
    const entry = limits[slot];
    if (!entry || entry.day !== todayKey(nowMs)) return cap;
    return Math.max(0, cap - entry.used);
}

export function consumeToday(limits: AdLimits, slot: string, cap: number, nowMs: number = Date.now()): boolean {
    const key = todayKey(nowMs);
    const entry = limits[slot];
    const used = entry && entry.day === key ? entry.used : 0;
    if (used >= cap) return false;
    limits[slot] = { used: used + 1, day: key };
    return true;
}

/** 开发/测试用：永远可播，第 N 次返回指定结果 */
export class MockAds implements AdsPort {
    constructor(private readonly outcome: AdOutcome = 'completed') {}
    isAvailable(): boolean {
        return true;
    }
    async showRewarded(requestId: string): Promise<AdResult> {
        return { requestId, outcome: this.outcome, raw: { mock: true } };
    }
}

/** 渠道没接入时使用：不画入口，调用即 unavailable */
export class NoAds implements AdsPort {
    isAvailable(): boolean {
        return false;
    }
    async showRewarded(requestId: string): Promise<AdResult> {
        return { requestId, outcome: 'unavailable' };
    }
}
