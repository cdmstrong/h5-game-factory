import { create } from 'zustand';

/**
 * Zustand 与工厂分层的关系：
 *
 * 框架里状态真相在 `domain/GameState`（纯 TS、可单测），
 * Zustand 只当 **UI 订阅层**：缓存 GameState 的快照给 React 用。
 *
 *   domain.execute(cmd) → GameState 变 → syncFromEngine(snapshot) → React 重渲染
 *
 * 绝不让 React 直接改玩法数值——那是第二份真相。
 */
export type Tab = 'shop' | 'log';
export type Mode = 'three' | 'phaser';

export type UiState = {
    coins: number;
    picked: string | null;
    tab: Tab;
    mode: Mode;
    buy: () => void;
    reset: () => void;
    setTab: (tab: Tab) => void;
    setMode: (mode: Mode) => void;
};

export const useUiStore = create<UiState>((set) => ({
    coins: 10,
    picked: null,
    tab: 'shop',
    mode: 'three',
    // 示范用：真实项目里 buy 应该 dispatch 到 domain，由 domain 回写快照
    buy: () => set((s) => ({ coins: s.coins + 1 })),
    reset: () => set({ coins: 10, picked: null }),
    setTab: (tab) => set({ tab }),
    setMode: (mode) => set({ mode }),
}));

/** 引擎侧（Three 拾取 / Phaser 事件 / 平台回调）更新 UI 状态的唯一入口。 */
export function syncFromEngine(patch: Partial<Pick<UiState, 'coins' | 'picked'>>): void {
    useUiStore.setState(patch);
}
