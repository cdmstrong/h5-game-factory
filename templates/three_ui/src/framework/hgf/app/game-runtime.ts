/**
 * GameRuntime：应用层的心脏。
 *
 * 它负责把四件事串起来：
 *   主循环 tick → 领域推进 → 快照广播 → UI 刷新
 *   离线结算 → 领域补算 → 一次性事件 → UI 提示
 *   玩家操作 → 命令 → 领域执行 → 结果 + 事件 → UI
 *   存/读档 → 迁移 → 领域重建
 *
 * 它**不认识 Phaser，也不认识 React**。
 */

import { Clock, type ClockOptions } from '../core/clock';
import type { DomainEvent, GameCommand, GameStateLike } from './game-state';
import { GameStore } from './game-store';
import type { ActionResult } from '../core/result';

export type RuntimeEventMap = {
    /** 一步 tick 产生了事件 */
    ticked: { steps: number; events: readonly DomainEvent[] };
    /** 一次命令执行完（无论成败） */
    acted: { command: GameCommand; result: ActionResult; events: readonly DomainEvent[] };
    /** 离线结算完成 */
    offline: { seconds: number; events: readonly DomainEvent[] };
    /** 状态变了，UI 可以刷新 */
    changed: void;
    /** 要给玩家看的提示 */
    message: { text: string };
};

type Handler<K extends keyof RuntimeEventMap> = (payload: RuntimeEventMap[K]) => void;

/**
 * 极简类型化事件总线。
 *
 * 比 `new EventEmitter()` 好在：事件名写错编译期就报，
 * 载荷类型也能对上（Spike B 里为什么要替换官方模板的 EventBus 就是这个原因）。
 */
export class TypedEmitter<E> {
    private readonly handlers = new Map<keyof E, Set<(payload: never) => void>>();

    on<K extends keyof E & keyof RuntimeEventMap>(event: K, handler: Handler<K>): () => void {
        let set = this.handlers.get(event);
        if (!set) {
            set = new Set();
            this.handlers.set(event, set);
        }
        set.add(handler as (payload: never) => void);
        return () => set?.delete(handler as (payload: never) => void);
    }

    emit<K extends keyof E & keyof RuntimeEventMap>(event: K, payload: RuntimeEventMap[K]): void {
        const set = this.handlers.get(event);
        if (!set) return;
        for (const handler of set) (handler as Handler<K>)(payload);
    }

    clear(): void {
        this.handlers.clear();
    }
}

export type GameRuntimeOptions<TState extends GameStateLike, TSnapshot extends object> = {
    state: TState;
    /** 从领域状态生成给 UI 的快照；由游戏自己写 */
    toSnapshot: (state: TState) => TSnapshot;
    clock?: ClockOptions;
    /** 注入时间源，测试可拨钟 */
    now?: () => number;
};

export class GameRuntime<TState extends GameStateLike, TSnapshot extends object> {
    readonly events = new TypedEmitter<RuntimeEventMap>();
    readonly clock: Clock;
    readonly store: GameStore<TSnapshot>;

    private state: TState;
    private readonly toSnapshot: (state: TState) => TSnapshot;
    private readonly now: () => number;
    private seenMs: number | null = null;

    constructor(options: GameRuntimeOptions<TState, TSnapshot>) {
        this.state = options.state;
        this.toSnapshot = options.toSnapshot;
        this.clock = new Clock(options.clock);
        this.now = options.now ?? (() => Date.now());
        this.store = new GameStore(this.toSnapshot(this.state));
    }

    getState(): TState {
        return this.state;
    }

    getSnapshot(): TSnapshot {
        return this.store.getSnapshot();
    }

    /**
     * 换掉整个领域状态（读档后使用）。
     *
     * 读档是异步的，而 Phaser 的 `create()` 是同步的，
     * 所以先用新档开局、读到档后再整体替换——玩家观感是"秒进"。
     */
    replaceState(state: TState): void {
        this.state = state;
        this.clock.reset();
        this.publish();
    }

    /**
     * 主循环调用。一帧可能推进 0 步（帧太快）或多步（掉帧）。
     */
    tickFrame(deltaMs: number): void {
        const steps = this.clock.advance(deltaMs);
        if (steps <= 0) return;
        this.runSteps(steps);
    }

    /** 直接推进若干步（测试与离线结算用） */
    runSteps(steps: number): void {
        if (steps <= 0) return;
        const result = this.state.tick(steps);
        this.publish();
        this.events.emit('ticked', { steps, events: result.events });
        for (const event of result.events) this.relayMessage(event);
    }

    /**
     * 离线结算。开档时调用一次。
     * @param lastSeenMs 存档里记录的"最后在线时间"
     */
    settleOffline(lastSeenMs: number | null): void {
        if (lastSeenMs === null) return;
        const seconds = this.clock.settleOffline(this.now(), lastSeenMs);
        if (seconds <= 0) return;

        const steps = Math.floor(seconds / this.clock.secondsPerStep);
        if (steps <= 0) return;

        const result = this.state.tick(steps);
        this.publish();
        this.events.emit('offline', { seconds, events: result.events });
        for (const event of result.events) this.relayMessage(event);
    }

    /**
     * 玩家操作入口。**UI 只能通过它改状态。**
     */
    dispatch(command: GameCommand): ActionResult {
        const result = this.state.execute(command);
        const events = result.events ?? [];
        this.publish();
        this.events.emit('acted', { command, result, events });
        if (result.msg) this.events.emit('message', { text: result.msg });
        for (const event of events) this.relayMessage(event);
        return result;
    }

    /** 存档字典 */
    toDict(): Record<string, unknown> {
        return this.state.toDict();
    }

    /** 记下"最后真正在玩"的时间，供下次开档算离线 */
    markSeen(): number {
        this.seenMs = this.clock.markSeen(this.now());
        return this.seenMs;
    }

    get lastSeenMs(): number | null {
        return this.seenMs;
    }

    /** 外部（如平台回调）想让 UI 提示一句话 */
    notify(text: string): void {
        this.events.emit('message', { text });
    }

    private publish(): void {
        this.store.setSnapshot(this.toSnapshot(this.state));
        this.events.emit('changed', undefined);
    }

    private relayMessage(event: DomainEvent): void {
        if (event.type === 'message') this.events.emit('message', { text: event.text });
    }
}
