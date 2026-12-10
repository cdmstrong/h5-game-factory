/**
 * Babylon 降级：低端设备 / 上下文不可用时，用静态图或纯 DOM 顶上。
 *
 * 判断依据**不猜 UA**——而是：
 *   1. WebGL 是否可用
 *   2. 是否明确被要求离线（比如省电模式）
 *
 * 具体的"降级后长什么样"由模板决定（一张背景图 / 一个纯色块），
 * 这里只提供能力判断与占位元素。
 *
 * 注意：这里**故意不 import `render-three/three-fallback`**。
 * babylon-only 的模板会裁掉 `render-three`，跨目录 import 会让它编译失败，
 * 还要额外放开分层校验。这段探测逻辑很短，复制一份更安全。
 */

export type BabylonCapability = {
    webgl2: boolean;
    webgl1: boolean;
    /** 可用的话优先用 Babylon */
    supported: boolean;
    /** 供 UI 提示的原因 */
    reason?: string;
};

/** 探测 WebGL 能力。只在启动时调用一次，结果缓存。 */
let cached: BabylonCapability | null = null;

export function detectBabylonCapability(): BabylonCapability {
    if (cached) return cached;

    if (typeof document === 'undefined') {
        cached = { webgl2: false, webgl1: false, supported: false, reason: '非浏览器环境' };
        return cached;
    }

    const canvas = document.createElement('canvas');
    let webgl2 = false;
    let webgl1 = false;

    try {
        webgl2 = Boolean(canvas.getContext('webgl2'));
        webgl1 = webgl2 || Boolean(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
    } catch {
        webgl2 = false;
        webgl1 = false;
    }

    cached = {
        webgl2,
        webgl1,
        supported: webgl1,
        ...(webgl1 ? {} : { reason: 'WebGL 不可用（浏览器禁用或设备不支持）' }),
    };
    return cached;
}

/** 测试用：重置探测缓存 */
export function resetCapabilityCache(): void {
    cached = null;
}

/**
 * 降级占位：返回一个铺满容器的元素。
 *
 * 用 `data-babylon-fallback` 标记，便于 smoke 断言"确实降级了"。
 */
export function createFallbackElement(options: { text?: string; background?: string } = {}): HTMLDivElement {
    const el = document.createElement('div');
    el.dataset.babylonFallback = 'true';
    el.style.cssText = [
        'position:absolute',
        'inset:0',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        `background:${options.background ?? '#0d1117'}`,
        'color:#8fa3bb',
        'font-size:16px',
        'font-family:system-ui, sans-serif',
    ].join(';');
    el.textContent = options.text ?? '3D 场景不可用，已切换到简化模式';
    return el;
}
