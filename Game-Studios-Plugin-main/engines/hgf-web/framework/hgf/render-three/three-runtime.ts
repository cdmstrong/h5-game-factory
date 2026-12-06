/**
 * Three 运行时：形态 3/4 的渲染基座。
 *
 * 这个文件是 `framework/` 里**唯一允许 import three** 的地方之一
 * （另一个是 `three-input.ts`）。`core / app / platform` 永远不碰它。
 *
 * 职责边界：
 *   - 持有 renderer / scene / camera
 *   - **自持主循环**（形态 3/4 没有 Phaser，这是唯一的 rAF）
 *   - 处理尺寸变化、页面隐藏、上下文丢失
 *   - 提供 dispose，把 GPU 资源真正释放
 *
 * 不负责：业务逻辑、UI、输入语义（交给 three-input + 调用方）。
 */

import * as THREE from 'three';

export type ThreeRuntimeOptions = {
    /** 容器元素，canvas 会被 append 进去 */
    container: HTMLElement;
    /** 背景色，默认深色 */
    clearColor?: number;
    /** 摄像机初始位置 */
    cameraPosition?: { x: number; y: number; z: number };
    /** 摄像机看向哪里 */
    cameraTarget?: { x: number; y: number; z: number };
    /** 像素比上限，移动端默认 2 */
    maxPixelRatio?: number;
    /** 每帧回调；delta 单位是秒，已钳制 */
    onFrame?: (delta: number, elapsed: number) => void;
};

export type ThreeRuntime = {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    /** 暂停渲染（页面隐藏时自动调用） */
    pause(): void;
    /** 恢复渲染 */
    resume(): void;
    /** 当前是否在跑 */
    readonly running: boolean;
    /** 累计渲染帧数，供诊断用 */
    readonly frameCount: number;
    /** 彻底释放：停循环、移除监听、dispose 所有资源、移除 canvas */
    dispose(): void;
    /** 注册"上下文丢失/恢复"回调 */
    onContextLost(cb: () => void): () => void;
    onContextRestored(cb: () => void): () => void;
};

/** 把场景里所有几何体/材质/贴图释放掉 */
export function disposeScene(scene: THREE.Scene): void {
    scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose?.();

        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) {
            for (const m of material) disposeMaterial(m);
        } else if (material) {
            disposeMaterial(material);
        }
    });
    scene.clear();
}

function disposeMaterial(material: THREE.Material): void {
    // 贴图挂在材质的任意字段上（map / normalMap / …），统扫一遍
    for (const value of Object.values(material as unknown as Record<string, unknown>)) {
        if (value && typeof value === 'object' && 'isTexture' in value) {
            (value as THREE.Texture).dispose();
        }
    }
    material.dispose();
}

export function createThreeRuntime(options: ThreeRuntimeOptions): ThreeRuntime {
    const {
        container,
        clearColor = 0x0d1117,
        cameraPosition = { x: 4.2, y: 3.4, z: 6.2 },
        cameraTarget = { x: 0, y: 0.6, z: 0 },
        maxPixelRatio = 2,
        onFrame,
    } = options;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 480;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.setSize(width, height, false);
    renderer.setClearColor(clearColor, 1);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
    camera.position.set(cameraPosition.x, cameraPosition.y, cameraPosition.z);
    camera.lookAt(cameraTarget.x, cameraTarget.y, cameraTarget.z);

    // —— 主循环：整个进程只有这一个 rAF
    let rafId = 0;
    let running = true;
    let elapsed = 0;
    let frames = 0;
    let last = performance.now();

    const tick = (now: number): void => {
        if (!running) return;

        // 切后台回来不会一次补一大段
        const delta = Math.min((now - last) / 1000, 0.05);
        last = now;
        elapsed += delta;
        frames += 1;

        onFrame?.(delta, elapsed);
        renderer.render(scene, camera);

        rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    // —— 页面隐藏时暂停，回来重置时间基准
    const onVisibility = (): void => {
        if (document.hidden) {
            running = false;
            cancelAnimationFrame(rafId);
        } else {
            running = true;
            last = performance.now();
            rafId = requestAnimationFrame(tick);
        }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // —— 尺寸：用 ResizeObserver，不用 window.resize（容器可能不是全屏）
    const resizeObserver = new ResizeObserver(() => {
        const w = container.clientWidth || width;
        const h = container.clientHeight || height;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    });
    resizeObserver.observe(container);

    // —— 上下文丢失
    const lostHandlers = new Set<() => void>();
    const restoredHandlers = new Set<() => void>();

    const onContextLost = (event: Event): void => {
        event.preventDefault();
        running = false;
        cancelAnimationFrame(rafId);
        for (const cb of lostHandlers) cb();
    };
    const onContextRestored = (): void => {
        running = true;
        last = performance.now();
        rafId = requestAnimationFrame(tick);
        for (const cb of restoredHandlers) cb();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const dispose = (): void => {
        running = false;
        cancelAnimationFrame(rafId);

        document.removeEventListener('visibilitychange', onVisibility);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        resizeObserver.disconnect();
        lostHandlers.clear();
        restoredHandlers.clear();

        disposeScene(scene);
        renderer.dispose();
        renderer.domElement.remove();
    };

    return {
        renderer,
        scene,
        camera,
        pause: () => {
            running = false;
            cancelAnimationFrame(rafId);
        },
        resume: () => {
            if (running) return;
            running = true;
            last = performance.now();
            rafId = requestAnimationFrame(tick);
        },
        get running() {
            return running;
        },
        get frameCount() {
            return frames;
        },
        dispose,
        onContextLost: (cb) => {
            lostHandlers.add(cb);
            return () => lostHandlers.delete(cb);
        },
        onContextRestored: (cb) => {
            restoredHandlers.add(cb);
            return () => restoredHandlers.delete(cb);
        },
    };
}
