import * as THREE from 'three';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from './state';
import type { SpikeCState } from './state';

/**
 * Three 层：自己的 canvas（z-index 0），渲染 3D 方块。
 *
 * 关键决定：
 *   - **不自持 rAF**：主循环归 Phaser。这里只暴露 `update(delta)`，
 *     由 Phaser 的 scene.update 驱动（docs/00 §7.1 的时钟纪律）
 *   - canvas `pointer-events: none`：所有输入先进 Phaser
 *   - 暴露 `pickAt(ndc)` 给 Phaser 转发调用
 */
export type ThreeLayer = {
    canvas: HTMLCanvasElement;
    pickAt(ndcX: number, ndcY: number): string | null;
    update(deltaSeconds: number, elapsed: number): void;
    programCount(): number;
    dispose(): void;
    onContextLost(cb: () => void): void;
};

export function createThreeLayer(container: HTMLElement, state: SpikeCState): ThreeLayer {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || DESIGN_WIDTH, container.clientHeight || DESIGN_HEIGHT, false);
    renderer.setClearColor(0x0d1117, 1);
    renderer.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    container.appendChild(renderer.domElement);

    renderer.domElement.addEventListener('webglcontextlost', (e: Event) => {
        e.preventDefault();
        state.contextLost += 1;
    });

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, (container.clientWidth || 720) / (container.clientHeight || 1280), 0.1, 100);
    camera.position.set(3.2, 2.6, 5.4);
    camera.lookAt(0, 0.6, 0);

    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1b2430, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(4, 6, 5);
    scene.add(key);

    const floorGeo = new THREE.PlaneGeometry(20, 20);
    const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: 0x16202d, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.name = 'floor';
    scene.add(floor);

    // 可拾取的目标：两个方块
    const geo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
    const cubeA = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x54c2f0, roughness: 0.85 }));
    cubeA.position.set(-1.3, 0.85, 0);
    cubeA.name = 'cube-blue';
    scene.add(cubeA);

    const cubeB = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xf0b44a, roughness: 0.85 }));
    cubeB.position.set(1.3, 0.85, 0);
    cubeB.name = 'cube-amber';
    scene.add(cubeB);

    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    // 调试：把方块投到 NDC，供验证脚本对齐坐标换算。
    // 注意：project() 不自动更新相机矩阵（raycaster.setFromCamera 会），
    // 所以这里必须手动 updateMatrixWorld，否则拿到的是单位矩阵的投影结果。
    const toNdc = (obj: THREE.Object3D) => {
        camera.updateMatrixWorld();
        const projected = obj.getWorldPosition(new THREE.Vector3()).project(camera);
        return { x: Number(projected.x.toFixed(4)), y: Number(projected.y.toFixed(4)) };
    };
    requestAnimationFrame(() => {
        (window as unknown as { __NDC__?: unknown }).__NDC__ = {
            blue: toNdc(cubeA),
            amber: toNdc(cubeB),
        };
    });

    const pickAt = (x: number, y: number): string | null => {
        ndc.set(x, y);
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects([cubeA, cubeB], false);
        return hits[0]?.object.name ?? null;
    };

    const update = (delta: number, elapsed: number): void => {
        cubeA.rotation.y += delta * 0.5;
        cubeB.rotation.y -= delta * 0.5;
        cubeA.position.y = 0.85 + Math.sin(elapsed * 1.4) * 0.08;
        cubeB.position.y = 0.85 + Math.sin(elapsed * 1.4 + 1.5) * 0.08;
        renderer.render(scene, camera);
    };

    return {
        canvas: renderer.domElement,
        pickAt,
        update,
        programCount: () => renderer.info.programs?.length ?? 0,
        dispose: () => {
            scene.traverse((obj: THREE.Object3D) => {
                const mesh = obj as THREE.Mesh;
                mesh.geometry?.dispose?.();
                const mat = mesh.material as THREE.Material | undefined;
                mat?.dispose();
            });
            scene.clear();
            renderer.dispose();
            renderer.domElement.remove();
        },
        onContextLost: () => {},
    };
}
