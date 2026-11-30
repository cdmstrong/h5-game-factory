/**
 * 存档服务：把 StoragePort + 版本 + 迁移串起来。
 *
 * 工厂规定存档分四个**互相正交**的文件：
 *   save           玩家游戏状态
 *   entitlements   已购权益（清档不丢）
 *   ad-limits      广告次数限制（运营限制，不是玩家资产）
 *   settings       音量/语言/偏好
 *
 * 正交的好处：清档只清 save，已购内容不会跟着没。
 */

import type { StoragePort } from './storage';
import { SAVE_VERSION, type LoadResult, type Migration, type SaveDict, migrate, packSave } from '../core/save';

export const SAVE_KEYS = {
    save: 'save',
    entitlements: 'entitlements',
    adLimits: 'ad-limits',
    settings: 'settings',
} as const;

export type SaveKey = (typeof SAVE_KEYS)[keyof typeof SAVE_KEYS];

export type SaveServiceOptions = {
    storage: StoragePort;
    migrations?: readonly Migration[];
    version?: number;
    /** 注入时钟，方便测试 */
    now?: () => number;
};

export class SaveService {
    private readonly storage: StoragePort;
    private readonly migrations: readonly Migration[];
    private readonly version: number;
    private readonly now: () => number;

    constructor(options: SaveServiceOptions) {
        this.storage = options.storage;
        this.migrations = options.migrations ?? [];
        this.version = options.version ?? SAVE_VERSION;
        this.now = options.now ?? (() => Date.now());
    }

    /**
     * 读取并迁移。没有任何数据时返回 `null`，由调用方决定新档初始值。
     */
    /**
     * 读取并迁移。没有任何数据时返回 `null`，由调用方决定新档初始值。
     *
     * `savedAt` 是信封上的写入时间（存档那一刻的 `now()`），
     * 离线结算用它、而不是让 domain 自己存时间戳——domain 要保持纯函数。
     */
    async load<TValue>(
        fromDict: (data: Record<string, unknown>) => TValue,
        key: SaveKey = SAVE_KEYS.save,
    ): Promise<(LoadResult<TValue> & { savedAt: number }) | null> {
        const raw = await this.storage.read<unknown>(key);
        if (raw === null) return null;

        try {
            const envelope = raw as { version?: number; data?: SaveDict; savedAt?: number };
            const version = typeof envelope.version === 'number' ? envelope.version : 0;
            const data = (envelope.data ?? {}) as SaveDict;
            const savedAt = typeof envelope.savedAt === 'number' ? envelope.savedAt : 0;
            const { data: migrated, applied } = migrate(data, version, this.version, this.migrations);
            return {
                value: fromDict(migrated),
                fromVersion: version,
                appliedMigrations: applied,
                fresh: false,
                savedAt,
            };
        } catch (error) {
            // 迁移失败不能静默新开档：把原始数据留在另一个键里，方便人工排查
            await this.storage.write(`${key}.broken-${this.now()}`, raw);
            throw error;
        }
    }

    async save(data: SaveDict, key: SaveKey = SAVE_KEYS.save): Promise<void> {
        await this.storage.write(key, packSave(data, this.now(), this.version));
    }

    /** 清档只清玩家进度，不动权益 */
    async erase(key: SaveKey = SAVE_KEYS.save): Promise<void> {
        await this.storage.remove(key);
    }

    /** 清空全部（测试与"重置所有数据"用） */
    async eraseAll(): Promise<void> {
        for (const key of Object.values(SAVE_KEYS)) await this.storage.remove(key);
    }

    get currentVersion(): number {
        return this.version;
    }
}
