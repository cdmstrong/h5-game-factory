import { describe, expect, it, vi } from 'vitest';
import { GameRuntime } from './game-runtime';
import type { GameCommand, GameStateLike, TickResult } from './game-state';
import { OK, FAIL, type ActionResult } from '../core/result';

/** 一个最小的领域实现，用来测 runtime 本身 */
class DemoState implements GameStateLike {
    readonly VERSION = 1;
    coins = 10;
    steps = 0;
    private pendingMessages: string[] = [];

    tick(steps: number): TickResult {
        this.steps += steps;
        this.coins += steps;
        return { events: [{ type: 'produced', amount: steps }] };
    }

    execute(command: GameCommand): ActionResult & { events?: TickResult['events'] } {
        switch (command.type) {
            case 'spend': {
                const amount = Number(command.payload?.amount ?? 0);
                if (this.coins < amount) return FAIL('金币不足', 'NO_COINS');
                this.coins -= amount;
                return OK(`花费 ${amount}`);
            }
            case 'boom':
                this.pendingMessages.push('炸了');
                return { ok: true, msg: '', events: [{ type: 'message', text: '炸了' }] };
            default:
                return FAIL(`未知命令 ${command.type}`, 'UNKNOWN');
        }
    }

    toDict(): Record<string, unknown> {
        return { coins: this.coins, steps: this.steps };
    }

    static fromDict(data: Record<string, unknown>): DemoState {
        const state = new DemoState();
        state.coins = typeof data.coins === 'number' ? data.coins : 10;
        state.steps = typeof data.steps === 'number' ? data.steps : 0;
        return state;
    }
}

type Snapshot = { coins: number; steps: number };

function makeRuntime(now = 0) {
    const state = new DemoState();
    const runtime = new GameRuntime<DemoState, Snapshot>({
        state,
        toSnapshot: (s) => ({ coins: s.coins, steps: s.steps }),
        now: () => now,
        clock: { secondsPerStep: 1, maxOfflineSeconds: 3600 },
    });
    return { state, runtime };
}

describe('GameRuntime', () => {
    it('快照在构造时就绪且是冻结的', () => {
        const { runtime } = makeRuntime();
        const snapshot = runtime.getSnapshot();
        expect(snapshot).toEqual({ coins: 10, steps: 0 });
        expect(Object.isFrozen(snapshot)).toBe(true);
    });

    it('tickFrame 累计到一步才推进', () => {
        const { runtime, state } = makeRuntime();
        for (let i = 0; i < 19; i += 1) runtime.tickFrame(50);
        expect(state.steps).toBe(0);

        runtime.tickFrame(50);
        expect(state.steps).toBe(1);
        expect(runtime.getSnapshot().coins).toBe(11);
    });

    it('dispatch 成功时更新快照', () => {
        const { runtime } = makeRuntime();
        const result = runtime.dispatch({ type: 'spend', payload: { amount: 4 } });
        expect(result.ok).toBe(true);
        expect(runtime.getSnapshot().coins).toBe(6);
    });

    it('dispatch 失败时快照不变，但仍广播 acted', () => {
        const { runtime } = makeRuntime();
        const acted: string[] = [];
        runtime.events.on('acted', (payload) => acted.push(`${payload.command.type}:${payload.result.ok}`));

        const result = runtime.dispatch({ type: 'spend', payload: { amount: 999 } });
        expect(result.ok).toBe(false);
        expect(result.code).toBe('NO_COINS');
        expect(runtime.getSnapshot().coins).toBe(10);
        expect(acted).toEqual(['spend:false']);
    });

    it('失败结果的消息也发给 UI', () => {
        const { runtime } = makeRuntime();
        const messages: string[] = [];
        runtime.events.on('message', (payload) => messages.push(payload.text));

        runtime.dispatch({ type: 'spend', payload: { amount: 999 } });
        expect(messages).toContain('金币不足');
    });

    it('领域事件里的 message 会被转发', () => {
        const { runtime } = makeRuntime();
        const messages: string[] = [];
        runtime.events.on('message', (payload) => messages.push(payload.text));

        runtime.dispatch({ type: 'boom' });
        expect(messages).toContain('炸了');
    });

    it('离线结算按注入时间计算', () => {
        const now = 100_000;
        const state = new DemoState();
        const runtime = new GameRuntime<DemoState, Snapshot>({
            state,
            toSnapshot: (s) => ({ coins: s.coins, steps: s.steps }),
            now: () => now,
            clock: { secondsPerStep: 1, maxOfflineSeconds: 3600 },
        });

        let offlineSeconds = 0;
        runtime.events.on('offline', (payload) => {
            offlineSeconds = payload.seconds;
        });

        // 两小时前
        runtime.settleOffline(now - 7200 * 1000);
        expect(offlineSeconds).toBe(3600); // 被 maxOfflineSeconds 钳制
        expect(state.steps).toBe(3600);
    });

    it('lastSeenMs 为 null 时不做离线结算', () => {
        const { runtime, state } = makeRuntime();
        runtime.settleOffline(null);
        expect(state.steps).toBe(0);
    });

    it('subscribe 能收到每次变化', () => {
        const { runtime } = makeRuntime();
        const snaps: Snapshot[] = [];
        const unsubscribe = runtime.store.subscribe((snap) => snaps.push(snap));

        runtime.dispatch({ type: 'spend', payload: { amount: 1 } });
        runtime.dispatch({ type: 'spend', payload: { amount: 1 } });
        expect(snaps).toHaveLength(2);
        expect(snaps[1].coins).toBe(8);

        unsubscribe();
        runtime.dispatch({ type: 'spend', payload: { amount: 1 } });
        expect(snaps).toHaveLength(2);
    });

    it('markSeen 记录注入的时间', () => {
        const { runtime } = makeRuntime(12345);
        expect(runtime.markSeen()).toBe(12345);
        expect(runtime.lastSeenMs).toBe(12345);
    });

    it('notify 直接把文案发给 UI', () => {
        const { runtime } = makeRuntime();
        const spy = vi.fn();
        runtime.events.on('message', spy);
        runtime.notify('已保存');
        expect(spy).toHaveBeenCalledWith({ text: '已保存' });
    });

    it('toDict 透传领域序列化', () => {
        const { runtime } = makeRuntime();
        runtime.runSteps(3);
        expect(runtime.toDict()).toEqual({ coins: 13, steps: 3 });
    });
});

describe('GameStore', () => {
    it('快照是浅冻结的新对象', async () => {
        const { GameStore } = await import('./game-store');
        const store = new GameStore({ a: 1 });
        const first = store.getSnapshot();
        store.setSnapshot({ a: 2 });
        expect(first).not.toBe(store.getSnapshot());
        expect(Object.isFrozen(first)).toBe(true);
    });

    it('clearListeners 断开全部订阅', async () => {
        const { GameStore } = await import('./game-store');
        const store = new GameStore({ a: 1 });
        const spy = vi.fn();
        store.subscribe(spy);
        store.clearListeners();
        store.setSnapshot({ a: 2 });
        expect(spy).not.toHaveBeenCalled();
    });
});
