/**
 * 领域层契约。
 *
 * 引擎无关、可单测。工厂只要求这几件事，具体玩法怎么写不管：
 *   - `tick(steps)`：推进若干步，返回本步产生的事件
 *   - `toDict() / GameState.fromDict()`：序列化
 *   - `VERSION`：存档版本
 *
 * 页面**不许**直接改 state 上的字段，只能通过 GameRuntime 分发命令。
 */

import type { ActionResult } from '../core/result';

export type DomainEvent =
    | { type: 'produced'; amount: number }
    | { type: 'sold'; amount: number; revenue: number }
    | { type: 'upgraded'; level: number }
    | { type: 'unlocked'; id: string }
    | { type: 'message'; text: string };

export type TickResult = {
    events: readonly DomainEvent[];
};

/** 玩法命令：由 UI dispatch，由 GameState 执行 */
export type GameCommand = {
    type: string;
    payload?: Record<string, unknown>;
};

export type CommandResult = ActionResult & {
    events?: readonly DomainEvent[];
};

/**
 * 任何游戏状态都要满足的契约。
 * `GameRuntime` 只依赖这个接口，不依赖具体实现。
 */
export interface GameStateLike {
    /** 存档版本，改语义时 +1 并写迁移 */
    readonly VERSION: number;
    /** 推进 n 步 */
    tick(steps: number): TickResult;
    /** 执行一条命令 */
    execute(command: GameCommand): CommandResult;
    /** 序列化为存档字典 */
    toDict(): Record<string, unknown>;
}

export type GameStateCtor<T extends GameStateLike> = {
    VERSION: number;
    fromDict(data: Record<string, unknown>): T;
};
