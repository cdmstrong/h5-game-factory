/**
 * 存档：序列化 + 迁移。
 *
 * 三条纪律（gf-factory 踩出来的）：
 *   1. **加字段不用迁移**：`fromDict` 给默认值就够
 *   2. **改字段名 / 改语义必须写迁移**，并把 `SAVE_VERSION` +1
 *   3. **迁移缺步骤时明确报错，绝不静默按新档处理**
 *      —— 静默处理会把老玩家的档悄悄清空，是最难查的一类 bug
 */

export const SAVE_VERSION = 1;

export type SaveDict = Record<string, unknown>;

export type Migration = {
    /** 从哪个版本升上来（即迁移前的版本） */
    from: number;
    /** 迁移到哪个版本 */
    to: number;
    /** 说明这次改了什么，写进日志 */
    note: string;
    migrate: (data: SaveDict) => SaveDict;
};

export type SaveEnvelope = {
    version: number;
    savedAt: number;
    data: SaveDict;
};

export type LoadResult<T> = {
    value: T;
    /** 从哪个版本读出来的；新档为 currentVersion */
    fromVersion: number;
    /** 实际执行了哪些迁移 */
    appliedMigrations: readonly Migration[];
    /** 是否是新档（没读到数据 / 数据损坏） */
    fresh: boolean;
    /** 数据损坏等需要让上层知道的问题 */
    warning?: string;
};

export class SaveError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'SaveError';
    }
}

/**
 * 迁移表：key 是「从哪个版本升上来」。
 *
 * 工厂初始为空（v1 就是第一版）。以后每次改语义，在这里加一条。
 */
export const MIGRATIONS: readonly Migration[] = [];

function isPlainObject(value: unknown): value is SaveDict {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 把任意版本的数据升到 `targetVersion`。
 *
 * @throws SaveError 缺迁移步骤时抛出，**不会**返回半成品数据
 */
export function migrate(
    data: SaveDict,
    fromVersion: number,
    targetVersion: number = SAVE_VERSION,
    migrations: readonly Migration[] = MIGRATIONS,
): { data: SaveDict; applied: readonly Migration[] } {
    if (fromVersion > targetVersion) {
        throw new SaveError(
            `存档版本 ${fromVersion} 高于当前游戏支持的 ${targetVersion}，无法降级读取`,
        );
    }
    if (fromVersion === targetVersion) return { data, applied: [] };

    const applied: Migration[] = [];
    let current = data;
    let version = fromVersion;

    while (version < targetVersion) {
        const step = migrations.find((m) => m.from === version);
        if (!step) {
            throw new SaveError(
                `缺少从 v${version} 升到 v${version + 1} 的迁移步骤。` +
                    `老玩家的档不能被静默重新解释，请在 MIGRATIONS 里补一条。`,
            );
        }
        current = step.migrate(current);
        version = step.to;
        applied.push(step);
    }

    if (version !== targetVersion) {
        throw new SaveError(`迁移链结束于 v${version}，期望 v${targetVersion}`);
    }
    return { data: current, applied };
}

/** 把运行时状态序列化成信封。 */
export function packSave(data: SaveDict, nowMs: number, version: number = SAVE_VERSION): SaveEnvelope {
    return { version, savedAt: nowMs, data };
}

/**
 * 解包 + 迁移 + 交给 `fromDict` 构造运行时对象。
 *
 * `fromDict` 负责给新增字段填默认值——这一步不需要写迁移。
 */
export function unpackSave<TSaved extends SaveDict, TValue>(
    raw: unknown,
    fromDict: (data: TSaved) => TValue,
    targetVersion: number = SAVE_VERSION,
    migrations: readonly Migration[] = MIGRATIONS,
): LoadResult<TValue> {
    if (!isPlainObject(raw)) {
        throw new SaveError('存档不是对象');
    }
    const version = typeof raw.version === 'number' ? raw.version : 0;
    const data = isPlainObject(raw.data) ? raw.data : {};
    const { data: migrated, applied } = migrate(data, version, targetVersion, migrations);
    return {
        value: fromDict(migrated as TSaved),
        fromVersion: version,
        appliedMigrations: applied,
        fresh: false,
    };
}
