/**
 * Zustand 桥：把引擎无关的 `GameRuntime` 接到 React。
 *
 * 分层（docs/05 §3）：
 *
 *   domain/GameState（真相，纯 TS）
 *       ↓ runtime.publish() 产出快照
 *   bindRuntime 订阅 'changed'       ← 唯一写入口
 *       ↓
 *   Zustand store（UI 缓存）
 *       ↓
 *   React 组件按选择器订阅
 *
 * **组件不许直接 setState 改玩法数值**——要改就 `dispatch(command)`。
 */

import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { GameRuntime } from '../app/game-runtime';
import type { GameStateLike } from '../app/game-state';

export type RuntimeStore<T extends object> = {
    snapshot: T;
    setSnapshot: (snapshot: T) => void;
};

export type RuntimeBinding<T extends object> = {
    store: UseBoundStore<StoreApi<RuntimeStore<T>>>;
    /** 从 runtime 拉一次当前快照（读档后 / 手动刷新用） */
    sync: () => void;
    /** 断开订阅 */
    dispose: () => void;
};

/**
 * 建立 runtime → Zustand 的单向绑定。
 *
 * 在 React 之外调用（模块级或 app 启动时），不要在组件里建——
 * StrictMode 双挂载会建两个 store，状态就分裂了。
 */
export function bindRuntime<TState extends GameStateLike, T extends object>(
    runtime: GameRuntime<TState, T>,
): RuntimeBinding<T> {
    const store = create<RuntimeStore<T>>((set) => ({
        snapshot: runtime.getSnapshot(),
        setSnapshot: (snapshot) => set({ snapshot }),
    }));

    const unsubscribe = runtime.events.on('changed', () => {
        store.getState().setSnapshot(runtime.getSnapshot());
    });

    return {
        store,
        sync: () => store.getState().setSnapshot(runtime.getSnapshot()),
        dispose: unsubscribe,
    };
}
