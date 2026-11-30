import { GameRuntime } from '../framework/hgf/app/game-runtime';
import { initI18n } from '../game/i18n';
import { HighwayState, type GameSnapshot } from '../game/domain/highway-state';
import { createSaveService, restoreGame, saveNow, startAutoSave } from '../game/save-wiring';
import { bindRuntime } from '../framework/hgf/ui-react/runtime-store';
import { BALANCE } from '../game/data/game-data';

/**
 * 应用单例：runtime + 存档 + Store 绑定。
 * 必须在 React 之外创建（模块加载时），否则 StrictMode 双挂载会建两份。
 */
export function createGame() {
    initI18n();
    const save = createSaveService();

    const runtime = new GameRuntime<HighwayState, GameSnapshot>({
        state: new HighwayState(),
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

        async startSession(): Promise<{ fresh: boolean; offlineSeconds: number }> {
            if (sessionStarted) return { fresh: false, offlineSeconds: 0 };
            sessionStarted = true;

            let fresh = true;
            try {
                const restored = await restoreGame(save);
                if (!restored.fresh) {
                    runtime.replaceState(restored.state);
                    binding.sync();
                    fresh = false;
                }
            } catch (error) {
                console.error('[zombie-highway] 读档失败', error);
                runtime.notify('存档读取失败，已按新档开始');
            }

            runtime.markSeen();
            stopAutoSave = startAutoSave(save, () => runtime.getState());
            return { fresh, offlineSeconds: 0 };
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
