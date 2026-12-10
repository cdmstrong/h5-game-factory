/**
 * Babylon 资源释放辅助。
 *
 * Babylon 比 Three 省事：`scene.dispose()` 会连带释放 mesh / material / texture，
 * `engine.dispose()` 释放 GPU 上下文。所以日常只需要 runtime.dispose()。
 *
 * 这个文件只处理两种特殊情况：
 *   1. **只换场景内容、不换引擎**（切关卡 / 重开一局）——需要清空 mesh 但保留引擎
 *   2. **手工创建、不挂在场景树上的资源**（离屏 RenderTarget、预生成的纹理）
 */

import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';

/** 释放单个 mesh 及其材质（不碰共享材质） */
export function disposeMesh(mesh: AbstractMesh, options: { disposeMaterial?: boolean } = {}): void {
    const { disposeMaterial = true } = options;
    if (disposeMaterial && mesh.material) {
        const material = mesh.material as Material & { __shared?: boolean };
        // 标了 __shared 的材质是多个 mesh 共用的，不能在这里释放
        if (!material.__shared) material.dispose();
    }
    mesh.dispose();
}

/**
 * 清空场景内容但保留引擎与相机（切关卡 / 重开一局用）。
 *
 * 不传 `keep` 时会清掉除相机之外的所有 mesh；传了就只保留那些。
 */
export function clearSceneContent(scene: Scene, options: { keep?: AbstractMesh[] } = {}): number {
    const keep = new Set(options.keep ?? []);
    const doomed = scene.meshes.filter((mesh) => !keep.has(mesh));
    for (const mesh of doomed) disposeMesh(mesh);
    // 粒子 / 后期等挂件不在这里处理：它们由模板自己管理生命周期
    return doomed.length;
}
