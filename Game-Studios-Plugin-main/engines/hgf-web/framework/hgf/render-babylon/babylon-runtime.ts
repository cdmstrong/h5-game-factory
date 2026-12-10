/**
 * Babylon 运行时：形态 3/4 的第三个渲染基座。
 *
 * 这个文件是 `framework/` 里**唯一允许 import `@babylonjs/core`** 的地方之一
 * （另一个是 `babylon-input.ts`）。`core / app / platform` 永远不碰它。
 *
 * 职责边界与 `render-three/three-runtime.ts` 完全对齐：
 *   - 持有 Engine / Scene / Camera
 *   - **自持主循环**（形态 3/4 没有 Phaser，这是唯一的 render loop）
 *   - 处理尺寸变化、页面隐藏、上下文丢失
 *   - 提供 dispose，把 GPU 资源真正释放
 *
 * 不负责：业务逻辑、UI、输入语义（交给 babylon-input + 调用方）。
 *
 * ## 体积
 *
 * Babylon 必须**按子路径 import**（`@babylonjs/core/Engines/engine`）。
 * 直接 `import { Engine } from '@babylonjs/core'` 会把 75MB 的包整个拖进产物，
 * tree-shaking 失效。spike 实测：按子路径 + manualChunks 后 1,693 KB（gzip 403 KB）。
 *
 * ## 与 Three 的差异（实测，见 docs/11 §10）
 *
 * - Babylon 自己管理 GPU 资源，`scene.dispose()` + `engine.dispose()` 就够，
 *   不需要像 Three 那样手工 traverse 释放 geometry / material。
 * - `StandardMaterial` 没有 `useVertexColor`；thinInstance 的 color buffer 自动生效。
 */

import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { readBabylonStats, type BabylonStats } from './babylon-diagnostics';

export type BabylonRuntimeOptions = {
    /** 容器元素，canvas 会被 append 进去 */
    container: HTMLElement;
    /** 背景色，默认深色（与工厂其他模板一致） */
    clearColor?: { r: number; g: number; b: number; a: number };
    /** 摄像机初始位置 */
    cameraPosition?: { x: number; y: number; z: number };
    /** 摄像机看向哪里 */
    cameraTarget?: { x: number; y: number; z: number };
    /** 像素比上限，移动端默认 2 */
    maxPixelRatio?: number;
    /** 每帧回调；delta 单位是秒，已钳制到 50ms */
    onFrame?: (delta: number, elapsed: number) => void;
    /** 默认环境光强度；模板可以自己加灯，传 0 关掉 */
    ambientIntensity?: number;
};

export type BabylonRuntime = {
    engine: Engine;
    scene: Scene;
    camera: FreeCamera;
    /** canvas 引用，交给 babylon-input 用 */
    canvas: HTMLCanvasElement;
    /** 暂停渲染（页面隐藏时自动调用） */
    pause(): void;
    /** 恢复渲染 */
    resume(): void;
    /** 当前是否在跑 */
    readonly running: boolean;
    /** 累计渲染帧数，供诊断用 */
    readonly frameCount: number;
    /** fps / 活跃 mesh / 纹理缓存（draw call 见 babylon-diagnostics 的按需接口） */
    stats(): BabylonStats;
    /** 彻底释放：停循环、移除监听、dispose 场景与引擎、移除 canvas */
    dispose(): void;
    /** 注册"上下文丢失/恢复"回调 */
    onContextLost(cb: () => void): () => void;
    onContextRestored(cb: () => void): () => void;
};

export function createBabylonRuntime(options: BabylonRuntimeOptions): BabylonRuntime {
    const {
        container,
        clearColor = { r: 0.05, g: 0.067, b: 0.09, a: 1 },
        cameraPosition = { x: 4.2, y: 3.4, z: -6.2 },
        cameraTarget = { x: 0, y: 0.6, z: 0 },
        maxPixelRatio = 2,
        onFrame,
        ambientIntensity = 0.9,
    } = options;

    const canvas = document.createElement('canvas');
    canvas.dataset.testid = 'babylon-canvas';
    // touch-action:none 关掉浏览器手势，否则移动端拖拽会被当成滚动
    canvas.style.cssText = 'width:100%;height:100%;display:block;outline:none;touch-action:none';
    container.appendChild(canvas);

    const engine = new Engine(canvas, true, {
        // 关掉 Babylon 自己的自适应像素比，由我们统一控制上限
        adaptToDeviceRatio: false,
        preserveDrawingBuffer: false,
        stencil: true,
    });
    const applyPixelRatio = (): void => {
        engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    };
    applyPixelRatio();
    engine.resize();

    const scene = new Scene(engine);
    scene.clearColor = new Color4(clearColor.r, clearColor.g, clearColor.b, clearColor.a);

    const camera = new FreeCamera('camera', new Vector3(cameraPosition.x, cameraPosition.y, cameraPosition.z), scene);
    camera.setTarget(new Vector3(cameraTarget.x, cameraTarget.y, cameraTarget.z));
    // 第二个参数是 "noPreventDefault"；传 false 让 Babylon 自己 preventDefault
    camera.attachControl(canvas, false);

    if (ambientIntensity > 0) {
        const light = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
        light.intensity = ambientIntensity;
    }

    // —— 主循环：整个进程只有这一个 render loop
    let running = true;
    let frames = 0;
    let elapsed = 0;
    let last = performance.now();

    const tick = (): void => {
        if (!running) return;

        const now = performance.now();
        // 切后台回来不会一次补一大段
        const delta = Math.min((now - last) / 1000, 0.05);
        last = now;
        elapsed += delta;
        frames += 1;

        onFrame?.(delta, elapsed);
        scene.render();
    };
    engine.runRenderLoop(tick);

    // —— 页面隐藏时暂停，回来重置时间基准
    const onVisibility = (): void => {
        if (document.hidden) {
            running = false;
            engine.stopRenderLoop();
        } else if (!running) {
            running = true;
            last = performance.now();
            engine.runRenderLoop(tick);
        }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // —— 尺寸：用 ResizeObserver，不用 window.resize（容器可能不是全屏）
    const resizeObserver = new ResizeObserver(() => {
        applyPixelRatio();
        engine.resize();
    });
    resizeObserver.observe(container);

    // —— 上下文丢失 / 恢复：Babylon 自己会重建资源，这里只做状态通知
    const lostHandlers = new Set<() => void>();
    const restoredHandlers = new Set<() => void>();
    const lostObserver = engine.onContextLostObservable.add(() => {
        running = false;
        for (const cb of lostHandlers) cb();
    });
    const restoredObserver = engine.onContextRestoredObservable.add(() => {
        running = true;
        last = performance.now();
        for (const cb of restoredHandlers) cb();
    });

    // dispose 可能被调用两次（React StrictMode / HMR / 手动），必须幂等
    let disposed = false;
    const dispose = (): void => {
        if (disposed) return;
        disposed = true;

        running = false;
        engine.stopRenderLoop();

        document.removeEventListener('visibilitychange', onVisibility);
        resizeObserver.disconnect();
        lostHandlers.clear();
        restoredHandlers.clear();
        if (lostObserver) engine.onContextLostObservable.remove(lostObserver);
        if (restoredObserver) engine.onContextRestoredObservable.remove(restoredObserver);

        camera.detachControl();
        scene.dispose();
        engine.dispose();
        canvas.remove();
    };

    return {
        engine,
        scene,
        camera,
        canvas,
        pause: () => {
            running = false;
            engine.stopRenderLoop();
        },
        resume: () => {
            if (running || disposed) return;
            running = true;
            last = performance.now();
            engine.runRenderLoop(tick);
        },
        get running() {
            return running;
        },
        get frameCount() {
            return frames;
        },
        stats: () => readBabylonStats(engine, scene),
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
