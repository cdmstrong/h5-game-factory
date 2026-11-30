import { BrowserStorage } from '../framework/hgf/platform/storage';
import { SaveService, SAVE_KEYS } from '../framework/hgf/platform/save-service';
import { TycoonState, GAME_STATE_VERSION } from '../game/domain/tycoon-state';

/**
 * 存档接线。
 *
 * 三件事：
 *   - 读档：有档就恢复，没有就新开
 *   - 离线：用信封上的 `savedAt` 算离线时长
 *   - 定时写：每 N 秒落一次盘
 *
 * 存档与权益/限次是**四个独立键**（见 framework 的 save-service）：
 * 清档只清 save，已购内容不会跟着没。
 */
export function createSaveService(now: () => number = () => Date.now()): SaveService {
    return new SaveService({
        storage: new BrowserStorage('ui-flat:'),
        version: GAME_STATE_VERSION,
        now,
    });
}

export type RestoreResult = {
    state: TycoonState;
    /** 上次落盘时间；新档为 null */
    savedAt: number | null;
    fresh: boolean;
};

export async function restoreGame(save: SaveService): Promise<RestoreResult> {
    const loaded = await save.load<TycoonState>(
        (data) => TycoonState.fromDict(data),
        SAVE_KEYS.save,
    );

    if (!loaded) {
        return { state: new TycoonState(), savedAt: null, fresh: true };
    }
    return { state: loaded.value, savedAt: loaded.savedAt, fresh: false };
}

/** 定时落盘：返回停止函数 */
export function startAutoSave(
    save: SaveService,
    getState: () => TycoonState,
    intervalMs = 5000,
): () => void {
    const timer = window.setInterval(() => {
        void save.save(getState().toDict(), SAVE_KEYS.save);
    }, intervalMs);

    return () => window.clearInterval(timer);
}

/** 立即落盘（切页、隐藏页面、退出前调用） */
export async function saveNow(save: SaveService, state: TycoonState): Promise<void> {
    await save.save(state.toDict(), SAVE_KEYS.save);
}
