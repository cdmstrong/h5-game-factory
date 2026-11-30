/**
 * Three 输入：DOM 事件 → NDC → Raycaster。
 *
 * 形态 3/4 里 UI 是 DOM，只有**没被 UI 挡住**的地方才该落到 3D。
 * 所以这里最简单的做法是：把监听器挂在 canvas 上，
 * DOM 覆盖层（面板）自己会吃掉事件，不会穿透到 canvas。
 *
 * 形态 2（双 canvas）才需要复杂的优先级路由，见 docs/00 §7.2。
 */

import * as THREE from 'three';

export type PickResult = {
    /** 命中的对象名（`mesh.name`） */
    name: string;
    object: THREE.Object3D;
    point: THREE.Vector3;
    distance: number;
};

export type ThreeInputOptions = {
    renderer: THREE.WebGLRenderer;
    camera: THREE.Camera;
    scene: THREE.Scene;
    /** 只有这些对象参与拾取；不传则对所有可拾取对象求交 */
    pickables?: () => THREE.Object3D[];
    /** 点击命中的回调 */
    onPick?: (result: PickResult) => void;
    /** 点击空白处（没命中任何对象） */
    onMiss?: () => void;
};

export type ThreeInput = {
    /** 手动在屏幕坐标处做一次拾取，返回命中结果 */
    pickAt(clientX: number, clientY: number): PickResult | null;
    dispose(): void;
};

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

/**
 * 把屏幕坐标转成 NDC。
 *
 * 注意用 **canvas 的 boundingRect**，不是 window.innerWidth：
 * canvas 可能被 FIT/letterbox 缩放过，用窗口尺寸会系统性偏移。
 */
export function toNdc(clientX: number, clientY: number, rect: DOMRect): THREE.Vector2 {
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return pointer;
}

export function createThreeInput(options: ThreeInputOptions): ThreeInput {
    const { renderer, camera, scene, pickables, onPick, onMiss } = options;
    const canvas = renderer.domElement;
    const pickTargets = pickables ?? (() => scene.children);

    const pickAt = (clientX: number, clientY: number): PickResult | null => {
        const rect = canvas.getBoundingClientRect();
        // 点不在 canvas 内就不拾取（DOM 面板上的点击会走到这里之外）
        if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
            return null;
        }

        const ndc = toNdc(clientX, clientY, rect);
        raycaster.setFromCamera(ndc, camera);

        const hits = raycaster.intersectObjects(pickTargets(), true);
        const hit = hits.find((h) => h.object.visible && h.object.name);
        if (!hit) return null;

        return {
            name: hit.object.name,
            object: hit.object,
            point: hit.point.clone(),
            distance: hit.distance,
        };
    };

    const handlePointerUp = (event: PointerEvent): void => {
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
