import { BrowserStorage } from '../framework/hgf/platform/storage';
import { SaveService, SAVE_KEYS } from '../framework/hgf/platform/save-service';
import { MayorState, GAME_STATE_VERSION } from '../game/domain/mayor-state';

export function createSaveService(now: () => number = () => Date.now()): SaveService {
    return new SaveService({
        storage: new BrowserStorage('mayor:'),
        version: GAME_STATE_VERSION,
        now,
    });
}

export type RestoreResult = {
    state: MayorState;
    savedAt: number | null;
    fresh: boolean;
};

export async function restoreGame(save: SaveService): Promise<RestoreResult> {
    const loaded = await save.load<MayorState>((data) => MayorState.fromDict(data), SAVE_KEYS.save);
    if (!loaded) return { state: new MayorState(), savedAt: null, fresh: true };
    return { state: loaded.value, savedAt: loaded.savedAt, fresh: false };
}

export function startAutoSave(save: SaveService, getState: () => MayorState, intervalMs = 4000): () => void {
    const timer = window.setInterval(() => {
        void save.save(getState().toDict(), SAVE_KEYS.save);
    }, intervalMs);
    return () => window.clearInterval(timer);
}

export async function saveNow(save: SaveService, state: MayorState): Promise<void> {
    await save.save(state.toDict(), SAVE_KEYS.save);
}
