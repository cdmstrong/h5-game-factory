/**
 * 时钟：离线结算与 tick 的唯一时间来源。
 *
 * 设计要点（三条都来自 gf-factory 的教训）：
 *   1. **不读系统时间**：`now()` 由外部注入，测试可以任意拨钟
 *   2. **固定步长推进**：`advance(deltaMs)` 内部按 `stepMs` 切分，
 *      避免不同帧率下产出不一致
 *   3. **离线结算单独走 `settleOffline`**：它只做钳制与计算，
 *      不负责发奖励文案（那是 app 层的事）
 */

export type ClockOptions = {
    /** 一次 tick 代表多少游戏秒，默认 1 */
    secondsPerStep?: number;
    /** 离线最多结算多少秒，默认 8 小时 */
    maxOfflineSeconds?: number;
};

export class Clock {
    readonly secondsPerStep: number;
    readonly maxOfflineSeconds: number;

    private accumulatedMs = 0;
    private steps = 0;
    private lastRealMs: number | null = null;

    constructor(options: ClockOptions = {}) {
        this.secondsPerStep = options.secondsPerStep ?? 1;
        this.maxOfflineSeconds = options.maxOfflineSeconds ?? 8 * 3600;
    }

    /** 累计已推进的步数（= 游戏内经过的 step 数） */
    get totalSteps(): number {
        return this.steps;
    }

    /** 累计已推进的游戏秒 */
    get totalSeconds(): number {
        return this.steps * this.secondsPerStep;
    }

    /**
     * 推进真实时间。
     * @returns 本次应执行的步数（可能为 0）
     */
    advance(deltaMs: number): number {
        if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0;

        // 单帧上限 50ms：切后台回来不会一次补几百步
        const clamped = Math.min(deltaMs, 50);
        this.accumulatedMs += clamped;

        const stepMs = this.secondsPerStep * 1000;
        const ready = Math.floor(this.accumulatedMs / stepMs);
        if (ready <= 0) return 0;

        this.accumulatedMs -= ready * stepMs;
        this.steps += ready;
        return ready;
    }

    /**
     * 用真实时间戳计算离线时长。
     * @param nowMs 当前时间（Date.now() 或测试注入）
     * @param lastSeenMs 上次存档记录的时间
     * @returns 需要结算的秒数（已钳制，可能为 0）
     */
    settleOffline(nowMs: number, lastSeenMs: number): number {
        if (!Number.isFinite(nowMs) || !Number.isFinite(lastSeenMs)) return 0;
        const elapsed = Math.floor((nowMs - lastSeenMs) / 1000);
        if (elapsed <= 0) return 0;
        return Math.min(elapsed, this.maxOfflineSeconds);
    }

    /** 记录"最后一次真正在玩"的时间戳，供下次开档算离线。 */
    markSeen(nowMs: number): number {
        this.lastRealMs = nowMs;
        return nowMs;
    }

    get lastSeenMs(): number | null {
        return this.lastRealMs;
    }

    reset(): void {
        this.accumulatedMs = 0;
        this.steps = 0;
        this.lastRealMs = null;
    }
}
