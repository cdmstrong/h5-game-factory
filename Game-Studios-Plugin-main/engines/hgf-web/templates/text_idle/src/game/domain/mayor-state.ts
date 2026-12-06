/**
 * 玩法规则：市长养成日记。
 *
 * 纯 TS，不 import react / DOM——text_idle 是「core/app 零引擎污染」的架构测试。
 */

import { FAIL, OK, type ActionResult } from '../../framework/hgf/core/result';
import type { DomainEvent, GameCommand, GameStateLike, TickResult } from '../../framework/hgf/app/game-state';
import {
    BALANCE,
    CITY_LEVELS,
    EVENTS,
    POLICIES,
    findPolicy,
    validateConfig,
    type PolicyConfig,
} from '../data/game-data';

export const GAME_STATE_VERSION = 1;

export type DiaryEntry = {
    month: number;
    /** 事件 / 决策的日记文本 */
    text: string;
    kind: 'event' | 'policy' | 'monthly' | 'milestone' | 'warning';
};

export type PolicyView = {
    id: string;
    name: string;
    desc: string;
    cost: number;
    active: boolean;
    locked: boolean;
    /** 为什么锁着（展示用） */
    lockReason?: string;
    perMonth: PolicyConfig['perMonth'];
};

export type MayorSnapshot = {
    coins: number;
    approval: number;
    growth: number;
    /** 累计建设点（升级用） */
    totalGrowth: number;
    level: number;
    levelName: string;
    /** 游戏内年月，从 1 年 1 月开始 */
    year: number;
    month: number;
    /** 游戏内总月数（存档展示用） */
    elapsedMonths: number;
    /** 本月预估收支 */
    monthlyIncome: number;
    monthlyExpense: number;
    /** 连续低民意月数（弹劾倒计时） */
    lowApprovalStreak: number;
    activePolicies: readonly string[];
    policies: readonly PolicyView[];
    diary: readonly DiaryEntry[];
    /** 已触发的里程碑 / 结局 */
    gameOver: null | { reason: 'impeached' | 'legend'; title: string; text: string };
};

export class MayorState implements GameStateLike {
    readonly VERSION = GAME_STATE_VERSION;

    coins: number = BALANCE.startCoins;
    approval: number = BALANCE.startApproval;
    growth = 0;
    totalGrowth = 0;
    level = 1;
    /** 游戏内月计数（从 1 开始） */
    elapsedMonths = 0;
    lowApprovalStreak = 0;
    gameOver: MayorSnapshot['gameOver'] = null;

    activePolicies: ReadonlySet<string> = new Set();
    firedEvents: ReadonlySet<string> = new Set();
    diary: DiaryEntry[] = [];

    constructor() {
        const errors = validateConfig();
        if (errors.length > 0) {
            throw new Error(`配置表错误：${errors.join('；')}`);
        }
    }

    // —— 只读

    get levelName(): string {
        return CITY_LEVELS[Math.min(this.level - 1, CITY_LEVELS.length - 1)];
    }

    get year(): number {
        return Math.floor((this.elapsedMonths - 1) / BALANCE.monthsPerYear) + 1;
    }

    get monthOfYear(): number {
        return ((this.elapsedMonths - 1) % BALANCE.monthsPerYear) + 1;
    }

    get baseTax(): number {
        return BALANCE.baseTaxPerMonth + Math.floor(this.totalGrowth / 10) * BALANCE.taxPerGrowth;
    }

    /** 本月固定支出：已开政策的 upkeep+coins 负项 */
    get monthlyExpense(): number {
        let expense = 0;
        for (const id of this.activePolicies) {
            const policy = findPolicy(id);
            if (!policy) continue;
            const upkeep = policy.perMonth.upkeep ?? 0;
            if (policy.perMonth.coins !== undefined && policy.perMonth.coins < 0) {
                expense += -policy.perMonth.coins + upkeep;
            } else {
                expense += upkeep;
            }
        }
        return expense;
    }

    isPolicyAvailable(policy: PolicyConfig): { ok: boolean; reason?: string } {
        if (this.gameOver) return { ok: false, reason: '任期内已结束' };
        if (this.activePolicies.has(policy.id)) return { ok: false, reason: '已实施' };
        if (this.level < (policy.minLevel ?? 1)) {
            return { ok: false, reason: `需要 ${policy.minLevel} 级城市` };
        }
        if (this.coins < policy.cost) return { ok: false, reason: '财政不足' };
        for (const other of policy.conflictsWith ?? []) {
            if (this.activePolicies.has(other)) {
                return { ok: false, reason: `与「${findPolicy(other)?.name}」互斥` };
            }
        }
        return { ok: true };
    }

    toSnapshot(): MayorSnapshot {
        const policies: PolicyView[] = POLICIES.map((p) => {
            const availability = this.isPolicyAvailable(p);
            return {
                id: p.id,
                name: p.name,
                desc: p.desc,
                cost: p.cost,
                active: this.activePolicies.has(p.id),
                locked: !availability.ok,
                ...(availability.reason ? { lockReason: availability.reason } : {}),
                perMonth: p.perMonth,
            };
        });

        return {
            coins: Math.round(this.coins),
            approval: Math.round(this.approval),
            growth: this.growth,
            totalGrowth: this.totalGrowth,
            level: this.level,
            levelName: this.levelName,
            year: this.year,
            month: this.monthOfYear,
            elapsedMonths: this.elapsedMonths,
            monthlyIncome: this.baseTax,
            monthlyExpense: this.monthlyExpense,
            lowApprovalStreak: this.lowApprovalStreak,
            activePolicies: [...this.activePolicies],
            policies,
            diary: this.diary.slice(-40),
            gameOver: this.gameOver,
        };
    }

    // —— 主循环：一个月过去了

    tick(steps: number): TickResult {
        const events: DomainEvent[] = [];
        if (steps <= 0 || this.gameOver) return { events };

        for (let i = 0; i < steps; i += 1) {
            this.tickMonth(events);
        }
        return { events };
    }

    private tickMonth(events: DomainEvent[]): void {
        this.elapsedMonths += 1;

        // 1. 税收 + 政策效果
        let income = this.baseTax;
        let approvalDelta = -BALANCE.approvalDecay;
        let growthDelta = 0;

        for (const id of this.activePolicies) {
            const policy = findPolicy(id);
            if (!policy) continue;
            // 民意低于门槛时政策失效（花着钱但没效果）
            if (policy.minApproval !== undefined && this.approval < policy.minApproval) {
                events.push({
                    type: 'message',
                    text: `「${policy.name}」因民意过低暂时失效`,
                });
                this.diary.push({
                    month: this.elapsedMonths,
                    text: `「${policy.name}」失效：民意低于 ${policy.minApproval}`,
                    kind: 'warning',
                });
                continue;
            }
            if (policy.perMonth.coins !== undefined) income += policy.perMonth.coins;
            if (policy.perMonth.approval !== undefined) approvalDelta += policy.perMonth.approval;
            if (policy.perMonth.growth !== undefined) growthDelta += policy.perMonth.growth;
        }

        this.coins += income;
        this.approval = clamp(this.approval + approvalDelta, 0, 100);
        this.growth += growthDelta;
        this.totalGrowth += growthDelta;

        this.diary.push({
            month: this.elapsedMonths,
            text: `月报：税收 ${income} 万，民意 ${Math.round(this.approval)}%，建设 +${growthDelta}`,
            kind: 'monthly',
        });

        // 2. 随机事件
        this.rollEvent(events);

        // 3. 升级检查
        this.checkLevelUp(events);

        // 4. 弹劾检查
        if (this.approval < BALANCE.impeachmentApproval) {
            this.lowApprovalStreak += 1;
            if (this.lowApprovalStreak >= BALANCE.impeachmentMonths) {
                this.gameOver = {
                    reason: 'impeached',
                    title: '任期结束',
                    text: `连续 ${BALANCE.impeachmentMonths} 个月民意低迷，议会通过了不信任案。你的市长生涯告一段落——${this.levelName}的发展蓝图交给了下一位。`,
                };
                events.push({ type: 'message', text: this.gameOver.title });
                return;
            }
        } else {
            this.lowApprovalStreak = 0;
        }
    }

    private rollEvent(events: DomainEvent[]): void {
        // once 事件（就职演讲这类剧情）优先于随机事件，不占随机名额：
        // 否则首月若摇中暴雨，就职演讲就永远没了（实测 flaky 的根因）。
        for (const event of EVENTS) {
            if (!event.when.once) continue;
            if (this.firedEvents.has(event.id)) continue;
            if (event.when.minApproval !== undefined && this.approval < event.when.minApproval) continue;
            if (event.when.maxApproval !== undefined && this.approval > event.when.maxApproval) continue;
            if (event.when.minCoins !== undefined && this.coins < event.when.minCoins) continue;
            if (event.when.maxCoins !== undefined && this.coins > event.when.maxCoins) continue;
            if (event.when.minLevel !== undefined && this.level < event.when.minLevel) continue;

            if (event.effect.coins !== undefined) this.coins += event.effect.coins;
            if (event.effect.approval !== undefined) {
                this.approval = clamp(this.approval + event.effect.approval, 0, 100);
            }
            this.firedEvents = new Set([...this.firedEvents, event.id]);
            this.diary.push({ month: this.elapsedMonths, text: `【${event.title}】${event.text}`, kind: 'event' });
            events.push({ type: 'message', text: `【${event.title}】${event.text}` });
        }

        // 随机事件：每月最多一个
        for (const event of EVENTS) {
            if (event.when.once) continue;
            if (event.when.once && this.firedEvents.has(event.id)) continue;
            if (event.when.minApproval !== undefined && this.approval < event.when.minApproval) continue;
            if (event.when.maxApproval !== undefined && this.approval > event.when.maxApproval) continue;
            if (event.when.minCoins !== undefined && this.coins < event.when.minCoins) continue;
            if (event.when.maxCoins !== undefined && this.coins > event.when.maxCoins) continue;
            if (event.when.minLevel !== undefined && this.level < event.when.minLevel) continue;

            const chance = event.when.chance ?? 1;
            if (Math.random() > chance) continue;

            if (event.effect.coins !== undefined) this.coins += event.effect.coins;
            if (event.effect.approval !== undefined) {
                this.approval = clamp(this.approval + event.effect.approval, 0, 100);
            }
            this.diary.push({ month: this.elapsedMonths, text: `【${event.title}】${event.text}`, kind: 'event' });
            events.push({ type: 'message', text: `【${event.title}】${event.text}` });
            break; // 每月最多一个随机事件
        }
    }

    private checkLevelUp(events: DomainEvent[]): void {
        const nextCost = BALANCE.levelUpGrowth[this.level - 1];
        if (nextCost === undefined) return;

        if (this.totalGrowth >= nextCost) {
            this.level += 1;
            const isMax = this.level >= CITY_LEVELS.length;
            this.diary.push({
                month: this.elapsedMonths,
                text: isMax ? `城市晋升为「${this.levelName}」——传奇市长！` : `城市晋升为「${this.levelName}」`,
                kind: 'milestone',
            });
            events.push({ type: 'message', text: `城市晋升：${this.levelName}` });

            if (isMax && !this.gameOver) {
                this.gameOver = {
                    reason: 'legend',
                    title: '国际都会达成',
                    text: `${this.elapsedMonths} 个月，你把一座小镇带成了国际都会。市民为你在广场立了铜像。这个纪录，以后就是别人的目标了。`,
                };
            }
        }
    }

    // —— 玩家动作

    execute(command: GameCommand): ActionResult & { events?: readonly DomainEvent[] } {
        switch (command.type) {
            case 'enact':
                return this.doEnact(String(command.payload?.id ?? ''));
            case 'repeal':
                return this.doRepeal(String(command.payload?.id ?? ''));
            case 'continue':
                // 结束画面 → 重新开始由 UI 层处理（调 fromDict 重建）
                return OK();
            default:
                return FAIL(`未知操作：${command.type}`, 'UNKNOWN_COMMAND');
        }
    }

    doEnact(id: string): ActionResult {
        const policy = findPolicy(id);
        if (!policy) return FAIL('政策不存在', 'NO_POLICY');
        const availability = this.isPolicyAvailable(policy);
        if (!availability.ok) return FAIL(availability.reason ?? '无法实施', 'LOCKED');

        this.coins -= policy.cost;
        this.activePolicies = new Set([...this.activePolicies, id]);
        this.diary.push({
            month: this.elapsedMonths,
            text: `实施「${policy.name}」：${policy.desc}`,
            kind: 'policy',
        });
        return OK(`已实施「${policy.name}」`);
    }

    doRepeal(id: string): ActionResult {
        if (!this.activePolicies.has(id)) return FAIL('未实施该政策', 'NOT_ACTIVE');
        const policy = findPolicy(id);
        this.activePolicies = new Set([...this.activePolicies].filter((p) => p !== id));
        this.diary.push({
            month: this.elapsedMonths,
            text: `撤销「${policy?.name ?? id}」`,
            kind: 'policy',
        });
        return OK(`已撤销「${policy?.name ?? id}」`);
    }

    // —— 存档

    toDict(): Record<string, unknown> {
        return {
            coins: this.coins,
            approval: this.approval,
            growth: this.growth,
            totalGrowth: this.totalGrowth,
            level: this.level,
            elapsedMonths: this.elapsedMonths,
            lowApprovalStreak: this.lowApprovalStreak,
            activePolicies: [...this.activePolicies],
            firedEvents: [...this.firedEvents],
            diary: this.diary.slice(-60),
        };
    }

    static fromDict(data: Record<string, unknown>): MayorState {
        const state = new MayorState();
        state.coins = numberOr(data.coins, BALANCE.startCoins);
        state.approval = clamp(numberOr(data.approval, BALANCE.startApproval), 0, 100);
        state.growth = Math.max(0, numberOr(data.growth, 0));
        state.totalGrowth = Math.max(0, numberOr(data.totalGrowth, 0));
        state.level = clampInt(numberOr(data.level, 1), 1, CITY_LEVELS.length);
        state.elapsedMonths = Math.max(0, numberOr(data.elapsedMonths, 0));
        state.lowApprovalStreak = Math.max(0, numberOr(data.lowApprovalStreak, 0));

        const readStrings = (raw: unknown): ReadonlySet<string> => {
            if (Array.isArray(raw)) {
                const values = raw.filter((v): v is string => typeof v === 'string');
                return new Set(values.filter((id) => findPolicy(id) !== undefined || id.length > 0));
            }
            return new Set();
        };
        state.activePolicies = new Set(
            [...readStrings(data.activePolicies)].filter((id) => findPolicy(id) !== undefined),
        );
        state.firedEvents = readStrings(data.firedEvents);

        const diary = data.diary;
        if (Array.isArray(diary)) {
            state.diary = diary
                .filter((e): e is DiaryEntry =>
                    typeof e === 'object' && e !== null &&
                    typeof (e as DiaryEntry).month === 'number' &&
                    typeof (e as DiaryEntry).text === 'string',
                )
                .slice(-60);
        }
        return state;
    }
}

function numberOr(raw: unknown, fallback: number): number {
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
    return clamp(Math.floor(value), min, max);
}
