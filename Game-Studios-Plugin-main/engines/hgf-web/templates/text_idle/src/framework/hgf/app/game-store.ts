/**
 * 应用层：状态容器 + 动作分发。
 *
 * 这一层是**引擎无关**的：
 *   - Phaser 场景订阅它来刷新界面
 *   - React 组件通过 Zustand 订阅它
 *   - 单测直接调它，不需要浏览器
 */


export type Listener<T> = (snapshot: T) => void;

/**
 * 最小可用的 store：
 *   - `getSnapshot()` 永远返回**新的冻结对象**，避免 UI 拿到可变引用后偷偷改
 *   - `subscribe()` 返回取消订阅函数
 */
export class GameStore<T extends object> {
    private current: T;
    private readonly listeners = new Set<Listener<T>>();

    constructor(initial: T) {
        this.current = freezeShallow(initial);
    }

    getSnapshot(): T {
        return this.current;
    }

    setSnapshot(next: T): void {
        this.current = freezeShallow(next);
        for (const listener of this.listeners) listener(this.current);
    }

    subscribe(listener: Listener<T>): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    /** 测试用：清空订阅 */
    clearListeners(): void {
        this.listeners.clear();
    }
}

function freezeShallow<T extends object>(value: T): T {
    return Object.freeze({ ...value });
}
