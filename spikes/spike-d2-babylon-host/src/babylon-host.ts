/**
 * Babylon 宿主（spike 版，将来提升为 framework/hgf/render-babylon/babylon-runtime.ts）。
 *
 * 职责边界与 `render-three/three-runtime.ts` 对齐：
 *   - 持有 Engine / Scene / Camera
 *   - **自持主循环**（整个页面只有这一个 render loop）
 *   - 处理尺寸变化、页面隐藏、上下文丢失
 *   - 提供 dispose，把 GPU 资源真正释放
 *
 * 不负责：业务逻辑、UI、输入语义。
 *
 * 体积注意：Babylon 必须按子路径 import（`@babylonjs/core/Engines/engine`），
 * 直接 `import { Engine } from '@babylonjs/core'` 会把整个 75MB 包拖进产物。
 */

import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';

export type BabylonHostOptions = {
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
    /** 每帧回调；delta 单位是秒，已钳制 */
    onFrame?: (delta: number, elapsed: number) => void;
};

export type BabylonHost = {
    engine: Engine;
    scene: Scene;
    camera: FreeCamera;
    pause(): void;
    resume(): void;
    readonly running: boolean;
    readonly frameCount: number;
    /** 诊断：fps / 活跃 mesh 数 / 纹理缓存数 */
    stats(): { fps: number; activeMeshes: number; textures: number };
    dispose(): void;
    onContextLost(cb: () => void): () => void;
    onContextRestored(cb: () => void): () => void;
};

export function createBabylonHost(options: BabylonHostOptions): BabylonHost {
    const {
        container,
        clearColor = { r: 0.05, g: 0.067, b: 0.09, a: 1 },
        cameraPosition = { x: 4.2, y: 3.4, z: -6.2 },
        cameraTarget = { x: 0, y: 0.6, z: 0 },
        maxPixelRatio = 2,
        onFrame,
    } = options;

    const canvas = document.createElement('canvas');
    canvas.dataset.testid = 'babylon-canvas';
    canvas.style.cssText = 'width:100%;height:100%;display:block;outline:none;touch-action:none';
    container.appendChild(canvas);

    const engine = new Engine(canvas, true, {
        // 关闭 Babylon 自己的自适应像素比，由我们统一控制上限
        adaptToDeviceRatio: false,
        preserveDrawingBuffer: false,
        stencil: true,
    });
    engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    engine.resize();

    const scene = new Scene(engine);
    scene.clearColor = new Color4(clearColor.r, clearColor.g, clearColor.b, clearColor.a);

    const camera = new FreeCamera('camera', new Vector3(cameraPosition.x, cameraPosition.y, cameraPosition.z), scene);
    camera.setTarget(new Vector3(cameraTarget.x, cameraTarget.y, cameraTarget.z));
    camera.attachControl(canvas, false);

    const light = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
    light.intensity = 0.9;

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
            engine.stopRenderLoop();
            running = false;
        } else if (!running) {
            running = true;
            last = performance.now();
            engine.runRenderLoop(tick);
        }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // —— 尺寸：用 ResizeObserver，不用 window.resize（容器可能不是全屏）
    const resizeObserver = new ResizeObserver(() => {
        engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, maxPixelRatio));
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

    const dispose = (): void => {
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
        pause: () => {
            running = false;
            engine.stopRenderLoop();
        },
        resume: () => {
            if (running) return;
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
        stats: () => ({
            fps: engine.getFps(),
            activeMeshes: scene.getActiveMeshes().length,
            textures: engine.getLoadedTexturesCache().length,
        }),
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
