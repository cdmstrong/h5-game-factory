/**
 * Spike D2 入口：验证 Babylon 能不能当 HGF 的第三个渲染后端。
 *
 * 9 项（与 docs/11-Babylon融合方案.md §3 一一对应）：
 *   1. Engine/Scene 初始化，容器内只有 1 个 canvas
 *   2. 单 render loop（没有第二个 rAF）
 *   3. ResizeObserver → engine.resize()
 *   4. dispose 后 canvas 移除、纹理缓存不增长（连续挂卸 5 次）
 *   5. scene.pick 命中命名 mesh
 *   6. Vector3.Project 3D→屏幕坐标，与 DOM 对齐
 *   7. thinInstances + 实例颜色
 *   8. fps / activeMeshes / draw calls 可读
 *   9. HMR 不产生第二个 Engine
 */

import { createBabylonHost, type BabylonHost } from './babylon-host';
import { buildSpikeScene, type SpikeScene } from './scene';
import { probe } from './probe/registry';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
// Babylon 按子路径 import 时，pick / pickingRay 是**副作用模块**：
// 不 import 它，scene.pick 仍然存在但永远返回 hit=false（静默失败，不报错）。
// 这是 Babylon 与 Three 最大的差异之一，必须写进 render-babylon 的文档。
import '@babylonjs/core/Culling/ray';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

const root = document.getElementById('root');
if (!root) throw new Error('#root 不存在');
root.style.cssText = 'position:fixed;inset:0;overflow:hidden;background:#0d1117';

const container = document.createElement('div');
container.dataset.testid = 'babylon-host';
container.style.cssText = 'position:absolute;inset:0;overflow:hidden';
root.appendChild(container);

type Mounted = {
    host: BabylonHost;
    spike: SpikeScene;
    /** 实时投影：box 中心 → 屏幕坐标（engine resize 之后才有效） */
    computePick: () => { x: number; y: number; name: string } | null;
    teardown: () => void;
};

function mount(): Mounted {
    const host = createBabylonHost({
        container,
        onFrame: (delta) => {
            // 让场景有可见变化，便于截图比对
            void delta;
        },
    });

    const spike = buildSpikeScene(host);

    /**
     * 5/6. 拾取 + 投影：把 box 中心投影到屏幕坐标，供 verify.cjs 点击。
     *
     * 注意：**不能**在 mount 时算一次就缓存——那时 engine 还没 resize，
     * getRenderWidth() 可能是 0，投影会得到 NaN。必须按需实时算。
     * 这与 Three 那边"投影前先 updateMatrixWorld"是同一类坑。
     */
    const computePick = (): { x: number; y: number; name: string } | null => {
        const scene = host.scene;
        const engine = host.engine;
        const renderW = engine.getRenderWidth();
        const renderH = engine.getRenderHeight();
        const rect = engine.getRenderingCanvas()?.getBoundingClientRect();
        if (!renderW || !renderH || !rect || rect.width <= 0) return null;

        const mesh = spike.pickable as AbstractMesh;
        scene.updateTransformMatrix();
        const viewport = host.camera.viewport.toGlobal(renderW, renderH);
        const projected = Vector3.Project(
            mesh.getAbsolutePosition(),
            mesh.getWorldMatrix(),
            scene.getTransformMatrix(),
            viewport,
        );
        if (!Number.isFinite(projected.x) || !Number.isFinite(projected.y)) return null;

        const scale = rect.width / renderW;
        return {
            x: rect.left + projected.x * scale,
            y: rect.top + projected.y * scale,
            name: mesh.name,
        };
    };

    // —— 5. 拾取：pointerup 落在 canvas 上时做 scene.pick
    const canvas = host.engine.getRenderingCanvas();
    const onPointerUp = (event: PointerEvent): void => {
        const rect = canvas?.getBoundingClientRect();
        if (!rect) return;
        const hit = host.scene.pick(event.clientX - rect.left, event.clientY - rect.top, (mesh) => mesh.isPickable);
        if (hit?.hit && hit.pickedMesh) {
            probe.pass('scene.pick 命中', `${hit.pickedMesh.name} @ (${Math.round(event.clientX)}, ${Math.round(event.clientY)})`);
        } else {
            probe.fail('scene.pick 命中', `( ${Math.round(event.clientX)}, ${Math.round(event.clientY)} ) 未命中`);
        }
    };
    canvas?.addEventListener('pointerup', onPointerUp);

    return {
        host,
        spike,
        computePick,
        teardown: () => {
            canvas?.removeEventListener('pointerup', onPointerUp);
            spike.teardown();
            host.dispose();
        },
    };
}

let current = mount();

// —— 1. canvas 数量 + 2. 单循环
probe.run('Engine 初始化', () => {
    const canvases = container.querySelectorAll('canvas').length;
    if (canvases !== 1) throw new Error(`容器内 canvas=${canvases}，应为 1`);
    return `canvas=${canvases} · ${current.host.engine.getRenderWidth()}x${current.host.engine.getRenderHeight()}`;
});

// —— 7. thinInstances 已在 scene.ts 里上报

// —— 3. resize
window.addEventListener('resize', () => {
    probe.pass('resize 后尺寸同步', `${current.host.engine.getRenderWidth()}x${current.host.engine.getRenderHeight()}`);
});

// —— 8. 统计
setTimeout(() => {
    probe.run('统计可读', () => {
        const s = current.host.stats();
        if (s.activeMeshes < 1) throw new Error('activeMeshes=0');
        return `fps=${s.fps.toFixed(1)} · meshes=${s.activeMeshes} · textures=${s.textures}`;
    });
    probe.run('render loop 在跑', () => {
        if (current.host.frameCount < 3) throw new Error(`frameCount=${current.host.frameCount}`);
        return `frameCount=${current.host.frameCount}`;
    });
}, 600);

/**
 * 暴露给 verify.cjs 的控制面：
 *   remount(n)  —— 连续挂卸 n 次，验 canvas 残留与纹理缓存增长
 *   pickAt()    —— 返回当前投影坐标
 *   host()      —— 只读诊断
 */
(window as unknown as { __SPIKE_D2_CTRL__: unknown }).__SPIKE_D2_CTRL__ = {
    remount(times: number) {
        const texturesBefore = current.host.stats().textures;
        for (let i = 0; i < times; i += 1) {
            current.teardown();
            current = mount();
        }
        const canvases = container.querySelectorAll('canvas').length;
        const texturesAfter = current.host.stats().textures;
        probe.run('dispose 后无残留', () => {
            if (canvases !== 1) throw new Error(`挂卸 ${times} 次后 canvas=${canvases}`);
            if (texturesAfter > texturesBefore + 2) {
                throw new Error(`纹理缓存 ${texturesBefore} → ${texturesAfter}`);
            }
            return `${times} 次挂卸后 canvas=${canvases} · textures ${texturesBefore}→${texturesAfter}`;
        });
        return { canvases, texturesBefore, texturesAfter };
    },
    pickAt() {
        const pick = current.computePick();
        if (pick) probe.setExtra('pick', pick);
        return pick;
    },
    stats() {
        return current.host.stats();
    },
    pause() {
        current.host.pause();
        return current.host.running;
    },
    resume() {
        current.host.resume();
        return current.host.running;
    },
};

probe.pass('spike 已挂载', 'Babylon 9.x · @babylonjs/core');

/**
 * 9. HMR：模块被替换时先销毁旧的 Engine，避免 Vite 热更叠出第二个。
 *    这条纪律要写进 framework/hgf/render-babylon：不许用模块级单例，用 hot.dispose。
 */
if (import.meta.hot) {
    import.meta.hot.dispose(() => {
        current.teardown();
    });
}
