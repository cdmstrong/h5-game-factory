/**
 * Babylon 输入：DOM 事件 → scene.pick，以及 3D → 屏幕投影。
 *
 * 与 `render-three/three-input.ts` 同一套语义：
 *   形态 3/4 里 UI 是 DOM，只有**没被 UI 挡住**的地方才该落到 3D。
 *   监听器挂在 canvas 上，DOM 覆盖层（面板）自己会吃掉事件，不会穿透到 canvas。
 *
 * ## 必须的副作用 import
 *
 * ```ts
 * import '@babylonjs/core/Culling/ray';
 * ```
 *
 * Babylon 按子路径 import 时，`scene.pick` 依赖 ray 模块注册的副作用。
 * **不 import 它，`scene.pick()` 仍然存在、仍然返回对象，但 `hit` 恒为 false，
 * 不抛错也不警告**（spike-d2 实测）。`createPickingRay` 才会抛
 * "Ray needs to be imported before as it contains a side-effect"。
 *
 * 这个 import 放在本文件里，调用方只要用了 babylon-input 就不会踩。
 *
 * ## 坐标约定
 *
 * `scene.pick` 用 **canvas 内坐标**（`clientX - rect.left`），不是 NDC。
 * Three 的 `Raycaster` 用 NDC，两者别混。
 */

import '@babylonjs/core/Culling/ray';

import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { PickingInfo } from '@babylonjs/core/Collisions/pickingInfo';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { BabylonRuntime } from './babylon-runtime';

export type BabylonPickResult = {
    /** 命中的对象名（`mesh.name`） */
    name: string;
    mesh: AbstractMesh;
    /** 命中点世界坐标 */
    point: { x: number; y: number; z: number };
    distance: number;
};

export type BabylonInputOptions = {
    runtime: BabylonRuntime;
    /** 只有这些对象参与拾取；不传则对所有 `isPickable` 的对象求交 */
    pickables?: () => AbstractMesh[];
    /** 点击命中的回调 */
    onPick?: (result: BabylonPickResult) => void;
    /** 点击空白处（没命中任何对象） */
    onMiss?: () => void;
    /** 只响应这些指针键，默认 ['left'] */
    buttons?: Array<'left' | 'right' | 'middle'>;
};

export type BabylonInput = {
    /** 手动在屏幕坐标处做一次拾取，返回命中结果 */
    pickAt(clientX: number, clientY: number): BabylonPickResult | null;
    dispose(): void;
};

const BUTTON_INDEX = { left: 0, right: 2, middle: 1 } as const;

function toResult(info: PickingInfo | null): BabylonPickResult | null {
    if (!info?.hit || !info.pickedMesh) return null;
    const p = info.pickedPoint;
    return {
        name: info.pickedMesh.name,
        mesh: info.pickedMesh,
        point: p ? { x: p.x, y: p.y, z: p.z } : { x: 0, y: 0, z: 0 },
        distance: info.distance,
    };
}

export function createBabylonInput(options: BabylonInputOptions): BabylonInput {
    const { runtime, pickables, onPick, onMiss, buttons = ['left'] } = options;
    const { canvas, scene } = runtime;
    const allowed = new Set<number>(buttons.map((b) => BUTTON_INDEX[b]));

    const pickAt = (clientX: number, clientY: number): BabylonPickResult | null => {
        const rect = canvas.getBoundingClientRect();
        // 点不在 canvas 内就不拾取（DOM 面板上的点击会走到这里之外）
        if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
            return null;
        }

        const targets = pickables?.();
        const predicate = targets
            ? (mesh: AbstractMesh) => targets.includes(mesh)
            : (mesh: AbstractMesh) => mesh.isPickable;

        return toResult(scene.pick(clientX - rect.left, clientY - rect.top, predicate));
    };

    const handlePointerUp = (event: PointerEvent): void => {
        if (!allowed.has(event.button)) return;
        const result = pickAt(event.clientX, event.clientY);
        if (result) onPick?.(result);
        else onMiss?.();
    };

    canvas.addEventListener('pointerup', handlePointerUp);

    return {
        pickAt,
        dispose: () => canvas.removeEventListener('pointerup', handlePointerUp),
    };
}

/**
 * 世界坐标 → **canvas 内**屏幕坐标。
 *
 * 两个必须注意的点（spike-d2 实测）：
 *   1. **不能在 mount 时算一次就缓存**：`engine.getRenderWidth()` 在首次 resize
 *      之前可能是 0，投影会得到 `NaN`；而 `scene.pick` 拿到 `NaN` 同样静默不命中。
 *      所以这个函数每次都实时算。
 *   2. 投影前先 `scene.updateTransformMatrix()`，否则相机矩阵是上一帧的
 *      （同 Three 的 `camera.updateMatrixWorld()` 坑）。
 *
 * 返回的是相对 canvas 的坐标；要发给 DOM（例如把飘字放在 3D 物体上方），
 * 自己加上 `canvas.getBoundingClientRect()` 的 left/top。
 */
export function projectToScreen(
    runtime: BabylonRuntime,
    world: { x: number; y: number; z: number },
    worldMatrix?: Matrix,
): { x: number; y: number } | null {
    const { engine, scene, camera } = runtime;
    const renderW = engine.getRenderWidth();
    const renderH = engine.getRenderHeight();
    if (!renderW || !renderH) return null;

    scene.updateTransformMatrix();
    const viewport = camera.viewport.toGlobal(renderW, renderH);
    const projected = Vector3.Project(
        new Vector3(world.x, world.y, world.z),
        worldMatrix ?? Matrix.IdentityReadOnly,
        scene.getTransformMatrix(),
        viewport,
    );

    if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y)) return null;
    return { x: projected.x, y: projected.y };
}
