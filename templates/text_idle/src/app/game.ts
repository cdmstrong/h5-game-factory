import { GameRuntime } from '../framework/hgf/app/game-runtime';
import { initI18n } from '../game/i18n';
import { MayorState, type MayorSnapshot } from '../game/domain/mayor-state';
import { BALANCE } from '../game/data/game-data';
import { createSaveService, restoreGame, saveNow, startAutoSave } from '../game/save-wiring';
import { bindRuntime, type RuntimeBinding } from '../framework/hgf/ui-react/runtime-store';

/**
 * 应用单例：必须在 React 之外创建（StrictMode 双挂载只建一次）。
 *
 * 与 three_ui 相同的两段式生命周期：startSession / stopSession。
 */
export function createGame() {
    initI18n();
    (window as unknown as { __GAME_COUNT__?: number }).__GAME_COUNT__ =
        ((window as unknown as { __GAME_COUNT__?: number }).__GAME_COUNT__ ?? 0) + 1;

    const save = createSaveService();

    const runtime = new GameRuntime<MayorState, MayorSnapshot>({
        state: new MayorState(),
        toSnapshot: (state) => state.toSnapshot(),
        clock: { secondsPerStep: BALANCE.secondsPerMonth, maxOfflineSeconds: BALANCE.maxOfflineMonths * BALANCE.secondsPerMonth },
    });

    const binding: RuntimeBinding<MayorSnapshot> = bindRuntime(runtime);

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
        // 调试探针：验证 runtime → store 订阅是否存活（verify 脚本用）
        __probe: () => {
            const before = binding.store.getState().snapshot.coins;
            runtime.dispatch({ type: 'noop-probe' });
            const after = binding.store.getState().snapshot.coins;
            return { storeAlive: true, before, after, changed: binding.store.getState().snapshot !== undefined };
        },
        flush,
        stopSession,

        async startSession(): Promise<{ fresh: boolean; offlineMonths: number }> {
            if (sessionStarted) return { fresh: false, offlineMonths: 0 };
            sessionStarted = true;

            let fresh = true;
            let offlineMonths = 0;

            try {
                const restored = await restoreGame(save);
                if (!restored.fresh) {
                    runtime.replaceState(restored.state);
                    binding.sync();
                    fresh = false;
                    if (restored.savedAt !== null) {
                        const before = runtime.clock.totalSeconds;
                        runtime.settleOffline(restored.savedAt);
                        offlineMonths = Math.floor((runtime.clock.totalSeconds - before) / BALANCE.secondsPerMonth);
                        binding.sync();
                    }
                }
            } catch (error) {
                console.error('[mayor] 读档失败', error);
                runtime.notify('存档读取失败，已按新任期开始');
            }

            runtime.markSeen();
            stopAutoSave = startAutoSave(save, () => runtime.getState());
            return { fresh, offlineMonths };
        },

        /** 重新开档（结束画面 → 再来一任） */
        async restart(): Promise<void> {
            runtime.replaceState(new MayorState());
            binding.sync();
            runtime.markSeen();
            await saveNow(save, runtime.getState());
        },

        destroy(): void {
            stopSession();
            flush();
            binding.dispose();
        },
    };
}

export type Game = ReturnType<typeof createGame>;
