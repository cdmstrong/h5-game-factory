import { createContext, useContext } from 'react';
import type { GameStateLike, GameCommand } from '../app/game-state';
import type { ActionResult } from '../core/result';

/**
 * RuntimeContext：把 runtime 的**最小能力**传给 React 树。
 *
 * 为什么只传一个窄接口，而不是整个 `GameRuntime`：
 *   `GameRuntime<TState, TSnapshot>` 的 `toSnapshot` 是逆变位置，
 *   传具体类型（ShopState）时无法赋给 `GameRuntime<GameStateLike, …>`。
 *   而 UI 实际只需要 dispatch / notify 两件事，窄接口既避开型变问题，
 *   也把"UI 不该碰领域对象"这条纪律落到了类型上。
 */
export type RuntimeHandle = {
    dispatch(command: GameCommand): ActionResult;
    notify(text: string): void;
    /** 只读类型标记：UI 不该通过它拿到领域实例 */
    readonly kind?: GameStateLike['VERSION'];
};

const RuntimeContext = createContext<RuntimeHandle | null>(null);

export const RuntimeProvider = RuntimeContext.Provider;

export function useRuntime(): RuntimeHandle {
    const runtime = useContext(RuntimeContext);
    if (!runtime) throw new Error('useRuntime 必须在 <RuntimeProvider> 内使用');
    return runtime;
}

/** 取一条命令分发器；不订阅状态，所以组件不会因状态变化而重渲染 */
export function useDispatch(): (command: GameCommand) => ActionResult {
    const runtime = useRuntime();
    return (command) => runtime.dispatch(command);
}

/** 把具体 runtime 收窄成 UI 用的句柄 */
export function toRuntimeHandle(runtime: {
    dispatch(command: GameCommand): ActionResult;
    notify(text: string): void;
}): RuntimeHandle {
    return runtime;
}
