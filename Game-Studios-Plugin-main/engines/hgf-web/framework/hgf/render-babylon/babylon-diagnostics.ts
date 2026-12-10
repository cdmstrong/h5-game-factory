/**
 * Babylon 诊断：fps / 活跃 mesh / 纹理缓存，以及可选的 draw call 计数。
 *
 * 单独成文件的原因：诊断 API 会触发场景统计，不适合塞进 runtime 的主循环；
 * 模板在 devtools 面板或 verify 探针里按需调用。
 *
 * draw call 单独提供，因为它要额外 import `Instrumentation/sceneInstrumentation`
 * （会进产物）。不想要这份体积的模板就不要调 `createDrawCallCounter`。
 */

import type { Engine } from '@babylonjs/core/Engines/engine';
import type { Scene } from '@babylonjs/core/scene';

export type BabylonStats = {
    /** 引擎报告的瞬时帧率 */
    fps: number;
    /** 本帧参与渲染的 mesh 数 */
    activeMeshes: number;
    /** 当前缓存的纹理数；反复挂卸时用它判断泄漏 */
    textures: number;
    /** 本帧 draw call 数；只有接了 createDrawCallCounter 才有值 */
    drawCalls?: number;
};

export function readBabylonStats(engine: Engine, scene: Scene, drawCalls?: number): BabylonStats {
    return {
        fps: engine.getFps(),
        activeMeshes: scene.getActiveMeshes().length,
        textures: engine.getLoadedTexturesCache().length,
        ...(drawCalls === undefined ? {} : { drawCalls }),
    };
}

export type DrawCallCounter = {
    /** 上一帧的 draw call 数 */
    readonly current: number;
    /** 停止统计并释放 instrumentation */
    dispose(): void;
};

/**
 * 可选的 draw call 计数器（懒加载 instrumentation，按需引入）。
 *
 * ```ts
 * const counter = await createDrawCallCounter(runtime.scene);
 * counter.current; // 上一帧 draw call
 * ```
 */
export async function createDrawCallCounter(scene: Scene): Promise<DrawCallCounter> {
    const { SceneInstrumentation } = await import('@babylonjs/core/Instrumentation/sceneInstrumentation');
    const instrumentation = new SceneInstrumentation(scene);
    // Babylon 9 的 drawCallsCounter 默认就在统计，没有 captureDrawCalls 开关
    return {
        get current() {
            return instrumentation.drawCallsCounter.current;
        },
        dispose: () => instrumentation.dispose(),
    };
}
