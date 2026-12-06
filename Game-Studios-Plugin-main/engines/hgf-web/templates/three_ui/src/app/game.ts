import { GameRuntime } from '../framework/hgf/app/game-runtime';
import { initI18n } from '../game/i18n';
import { ShopState, type GameSnapshot } from '../game/domain/shop-state';
import { createSaveService, restoreGame, saveNow, startAutoSave } from '../game/save-wiring';
import { bindRuntime } from '../framework/hgf/ui-react/runtime-store';
import { BALANCE } from '../game/data/game-data';

/**
 * 应用单例：runtime + 存档 + Store 绑定。
 *
 * **必须在 React 之外创建**（模块加载时），否则 StrictMode 双挂载会建两份。
 *
 * 生命周期分成两段，不要混：
 *   - `startSession()` / `stopSession()`：组件挂载时启停定时器（StrictMode 可重入）
 *   - `destroy()`：真正销毁，只在页面卸载或测试清理时调
 *
 * 踩过的坑：一开始把 `binding.dispose()` 放进组件的 cleanup，
 * StrictMode 第一次 unmount 就把订阅断了，第二次挂载后再也收不到状态更新——
 * 表现为"点了按钮，UI 纹丝不动"。
 */
export function createGame() {
    initI18n();
    const save = createSaveService();

    const runtime = new GameRuntime<ShopState, GameSnapshot>({
        state: new ShopState(),
        toSnapshot: (state) => state.toSnapshot(),
        clock: { secondsPerStep: BALANCE.tickSeconds, maxOfflineSeconds: BALANCE.maxOfflineSeconds },
    });

    const binding = bindRuntime(runtime);

    let stopAutoSave: (() => void) | null = null;
    let sessionStarted = false;

    const flush = (): void => {
        void saveNow(save, runtime.getState());
    };

    const stopSession = (): void => {
        stopAutoSave?.();
        stopAutoSave = null;
        sessionStarted = false;
    };

    return {
        runtime,
        binding,
        save,
        flush,
        stopSession,

        /**
         * 启动一次会话：读档 → 换状态 → 离线结算 → 定时存盘。
         * 可重复调用；已在会话中则直接返回。
         */
        async startSession(): Promise<{ fresh: boolean; offlineSeconds: number }> {
            if (sessionStarted) return { fresh: false, offlineSeconds: 0 };
            sessionStarted = true;

            let fresh = true;
            let offlineSeconds = 0;

            try {
                const restored = await restoreGame(save);
                if (!restored.fresh) {
                    runtime.replaceState(restored.state);
                    binding.sync();
                    fresh = false;
                    if (restored.savedAt !== null) {
                        const before = runtime.clock.totalSeconds;
                        runtime.settleOffline(restored.savedAt);
                        offlineSeconds = runtime.clock.totalSeconds - before;
                        binding.sync();
                    }
                }
            } catch (error) {
                console.error('[three_ui] 读档失败', error);
                runtime.notify('存档读取失败，已按新档开始');
            }

            runtime.markSeen();
            stopAutoSave = startAutoSave(save, () => runtime.getState());

            return { fresh, offlineSeconds };
        },

        /** 真正销毁：只在页面彻底卸载或测试清理时调用 */
        destroy(): void {
            stopSession();
            flush();
            binding.dispose();
        },
    };
}

export type Game = ReturnType<typeof createGame>;
