import * as THREE from 'three';

export type ThreeHandles = {
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    dispose: () => void;
};

/**
 * 形态 3/4 的最小 Three 运行时：
 *   - 一个 canvas，一个 renderer
 *   - 自己持有主循环（没有 Phaser）
 *   - DOM 事件直接做 raycast
 *   - 卸载时把 GPU 资源全部释放
 */
export function createThreeRuntime(container: HTMLElement): ThreeHandles {
    const width = container.clientWidth || 720;
    const height = container.clientHeight || 480;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x0d1117, 1);
    renderer.shadowMap.enabled = false;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0d1117, 12, 26);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(4.2, 3.4, 6.2);
    camera.lookAt(0, 0.6, 0);

    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1b2430, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(4, 7, 5);
    scene.add(key);

    // 地面
    const floorGeo = new THREE.PlaneGeometry(24, 24);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x1a2532, roughness: 0.95 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    // 可点击的箱子
    const boxGeo = new THREE.BoxGeometry(1.2, 1.2, 1.2);
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x54c2f0, roughness: 0.35, metalness: 0.1 });
    const box = new THREE.Mesh(boxGeo, boxMat);
    box.position.set(0, 0.6, 0);
    box.name = 'clickable-box';
    scene.add(box);

    // 背景柱阵，用来目检透视与雾
    const pillarGeo = new THREE.BoxGeometry(0.35, 2.4, 0.35);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2c3e52, roughness: 0.8 });
    for (let i = 0; i < 12; i += 1) {
        const pillar = new THREE.Mesh(pillarGeo, pillarMat);
        const angle = (i / 12) * Math.PI * 2;
        pillar.position.set(Math.cos(angle) * 6, 1.2, Math.sin(angle) * 6);
        scene.add(pillar);
    }

    // —— 主循环：自己持有，不存在第二个 rAF
    let rafId = 0;
    let running = true;
    let elapsed = 0;
    let last = performance.now();

    const tick = (now: number) => {
        if (!running) return;
        const delta = Math.min((now - last) / 1000, 0.05);
        last = now;
        elapsed += delta;

        box.rotation.y += delta * 0.6;
        box.position.y = 0.6 + Math.sin(elapsed * 1.4) * 0.12;

        renderer.render(scene, camera);
        rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    // 页面隐藏时暂停，回来时重置时间基准避免瞬移
    const onVisibility = () => {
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

    // 尺寸变化：用 ResizeObserver，不用 window.resize（容器可能不是全屏）
    const resizeObserver = new ResizeObserver(() => {
        const w = container.clientWidth || width;
        const h = container.clientHeight || height;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    });
    resizeObserver.observe(container);

    // —— 拾取：DOM 事件 → NDC → Raycaster
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (event: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(scene.children, false);
        const hit = hits.find((h) => h.object.name === 'clickable-box');
        if (hit) {
            window.dispatchEvent(new CustomEvent('spike-b:three-pick', { detail: { name: hit.object.name } }));
        }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    // 把命中测试用的屏幕坐标交给 verify 脚本
    const exposePickTarget = () => {
        const rect = renderer.domElement.getBoundingClientRect();
        const projected = box.position.clone().project(camera);
        (window as unknown as { __SPIKE_B_PICK__?: unknown }).__SPIKE_B_PICK__ = {
            x: rect.left + ((projected.x + 1) / 2) * rect.width,
            y: rect.top + ((1 - projected.y) / 2) * rect.height,
        };
    };
    // 等一帧再算，确保 camera 矩阵已更新
    requestAnimationFrame(exposePickTarget);

    // WebGL 上下文丢失
    const onContextLost = (event: Event) => {
        event.preventDefault();
        window.dispatchEvent(new CustomEvent('spike-b:context-lost'));
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const dispose = () => {
        running = false;
        cancelAnimationFrame(rafId);
        document.removeEventListener('visibilitychange', onVisibility);
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        resizeObserver.disconnect();

        scene.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (mesh.geometry) mesh.geometry.dispose();
            const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
            if (Array.isArray(material)) material.forEach((m) => m.dispose());
            else material?.dispose();
        });
        scene.clear();

        renderer.dispose();
        renderer.domElement.remove();
    };

    return { renderer, scene, camera, dispose };
}
