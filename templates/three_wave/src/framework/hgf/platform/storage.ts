/**
 * 存储 Port：第一版走 localStorage，但接口保持异步。
 *
 * 这样以后换 IndexedDB / 233 / TapTap 时，业务代码不用改。
 */
export interface StoragePort {
    read<T>(key: string): Promise<T | null>;
    write<T>(key: string, value: T): Promise<void>;
    remove(key: string): Promise<void>;
    keys(): Promise<string[]>;
}

/**
 * localStorage 实现。
 *
 * 注意：iOS 隐私模式下 localStorage 可用但写入会抛异常，
 * 所以这里要**吞掉写入异常并降级到内存**，否则游戏会直接崩。
 */
export class BrowserStorage implements StoragePort {
    private readonly memory = new Map<string, string>();
    private fallback = false;

    constructor(private readonly prefix = 'hgf:') {}

    private keyOf(key: string): string {
        return `${this.prefix}${key}`;
    }

    async read<T>(key: string): Promise<T | null> {
        const raw = this.readRaw(key);
        if (raw === null) return null;
        try {
            return JSON.parse(raw) as T;
        } catch {
            // 数据损坏：删掉，让上层按新档处理
            await this.remove(key);
            return null;
        }
    }

    async write<T>(key: string, value: T): Promise<void> {
        const raw = JSON.stringify(value);
        this.memory.set(this.keyOf(key), raw);
        if (this.fallback) return;
        try {
            window.localStorage.setItem(this.keyOf(key), raw);
        } catch {
            // 隐私模式 / 配额满：降级到内存，本会话仍然可用
            this.fallback = true;
        }
    }

    async remove(key: string): Promise<void> {
        this.memory.delete(this.keyOf(key));
        try {
            window.localStorage.removeItem(this.keyOf(key));
        } catch {
            /* ignore */
        }
    }

    async keys(): Promise<string[]> {
        const out = new Set<string>();
        for (const k of this.memory.keys()) out.add(k.slice(this.prefix.length));
        try {
            for (let i = 0; i < window.localStorage.length; i += 1) {
                const k = window.localStorage.key(i);
                if (k?.startsWith(this.prefix)) out.add(k.slice(this.prefix.length));
            }
        } catch {
            /* ignore */
        }
        return [...out];
    }

    /** 是否已降级到内存（测试与诊断用） */
    get isFallback(): boolean {
        return this.fallback;
    }

    private readRaw(key: string): string | null {
        const fromMemory = this.memory.get(this.keyOf(key));
        if (fromMemory !== undefined) return fromMemory;
        try {
            return window.localStorage.getItem(this.keyOf(key));
        } catch {
            return null;
        }
    }
}

/** 测试用的纯内存实现 */
export class MemoryStorage implements StoragePort {
    private readonly map = new Map<string, string>();

    async read<T>(key: string): Promise<T | null> {
        const raw = this.map.get(key);
        if (raw === undefined) return null;
        try {
            return JSON.parse(raw) as T;
        } catch {
            return null;
        }
    }

    async write<T>(key: string, value: T): Promise<void> {
        this.map.set(key, JSON.stringify(value));
    }

    async remove(key: string): Promise<void> {
        this.map.delete(key);
    }

    async keys(): Promise<string[]> {
        return [...this.map.keys()];
    }
}
