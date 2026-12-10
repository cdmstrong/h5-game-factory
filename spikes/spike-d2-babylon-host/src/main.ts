/**
 * Spike D2 入口：验证 Babylon 能不能当 HGF 的第三个渲染后端。
 *
 * **宿主、拾取、投影全部来自 `framework/hgf/render-babylon/`**——
 * 这个 spike 现在验的就是框架代码本身，不是它的一份拷贝。
 * 只有场景内容（box / 实例 / DOM 覆盖层）留在这里。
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

import { createBabylonRuntime, type BabylonRuntime } from '../../../framework/hgf/render-babylon/babylon-runtime';
import { createBabylonInput, projectToScreen } from '../../../framework/hgf/render-babylon/babylon-input';
import { buildSpikeScene, type SpikeScene } from './scene';
import { probe } from './probe/registry';

const root = document.getElementById('root');
if (!root) throw new Error('#root 不存在');
root.style.cssText = 'position:fixed;inset:0;overflow:hidden;background:#0d1117';

const container = document.createElement('div');
container.dataset.testid = 'babylon-host';
container.style.cssText = 'position:absolute;inset:0;overflow:hidden';
root.appendChild(container);

type Mounted = {
    runtime: BabylonRuntime;
    spike: SpikeScene;
    /** 实时投影：box 中心 → 屏幕坐标（engine resize 之后才有效） */
    computePick: () => { x: number; y: number; name: string } | null;
    teardown: () => void;
};

function mount(): Mounted {
    const runtime = createBabylonRuntime({ container });
    const spike = buildSpikeScene(runtime);

    /**
     * 投影不能缓存：mount 时 engine 可能还没 resize，getRenderWidth() 为 0，
     * 投影会得到 NaN（而 scene.pick 拿到 NaN 同样静默不命中）。这里按需实时算。
     */
    const computePick = (): { x: number; y: number; name: string } | null => {
        const rect = runtime.canvas.getBoundingClientRect();
        if (rect.width <= 0) return null;
        const projected = projectToScreen(
            runtime,
            spike.pickable.getAbsolutePosition(),
            spike.pickable.getWorldMatrix(),
        );
        if (!projected) return null;
        const scale = rect.width / runtime.engine.getRenderWidth();
        return {
            x: rect.left + projected.x * scale,
            y: rect.top + projected.y * scale,
            name: spike.pickable.name,
        };
    };

    // 拾取走框架的 createBabylonInput（它自带 Culling/ray 副作用 import）
    const input = createBabylonInput({
        runtime,
        pickables: () => [spike.pickable],
        onPick: (result) => probe.pass('scene.pick 命中', `${result.name} · distance=${result.distance.toFixed(2)}`),
        onMiss: () => probe.fail('scene.pick 命中', '未命中'),
    });

    return {
        runtime,
        spike,
        computePick,
        teardown: () => {
            input.dispose();
            spike.teardown();
            runtime.dispose();
        },
    };
}

let current = mount();

// —— 1. canvas 数量 + 2. 单循环
probe.run('Engine 初始化', () => {
    const canvases = container.querySelectorAll('canvas').length;
    if (canvases !== 1) throw new Error(`容器内 canvas=${canvases}，应为 1`);
    return `canvas=${canvases} · ${current.runtime.engine.getRenderWidth()}x${current.runtime.engine.getRenderHeight()}`;
});

// —— 3. resize
window.addEventListener('resize', () => {
    probe.pass(
        'resize 后尺寸同步',
        `${current.runtime.engine.getRenderWidth()}x${current.runtime.engine.getRenderHeight()}`,
    );
});

// —— 8. 统计
setTimeout(() => {
    probe.run('统计可读', () => {
        const s = current.runtime.stats();
        if (s.activeMeshes < 1) throw new Error('activeMeshes=0');
        return `fps=${s.fps.toFixed(1)} · meshes=${s.activeMeshes} · textures=${s.textures}`;
    });
    probe.run('render loop 在跑', () => {
        if (current.runtime.frameCount < 3) throw new Error(`frameCount=${current.runtime.frameCount}`);
        return `frameCount=${current.runtime.frameCount}`;
    });
}, 600);

/**
 * 暴露给 verify.cjs 的控制面。
 */
(window as unknown as { __SPIKE_D2_CTRL__: unknown }).__SPIKE_D2_CTRL__ = {
    remount(times: number) {
        const texturesBefore = current.runtime.stats().textures;
        for (let i = 0; i < times; i += 1) {
            current.teardown();
            current = mount();
        }
        const canvases = container.querySelectorAll('canvas').length;
        const texturesAfter = current.runtime.stats().textures;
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
        return current.runtime.stats();
    },
    pause() {
        current.runtime.pause();
        return current.runtime.running;
    },
    resume() {
        current.runtime.resume();
        return current.runtime.running;
    },
};

probe.pass('spike 已挂载', 'framework/hgf/render-babylon · @babylonjs/core 9.x');

/**
 * 9. HMR：模块被替换时先销毁旧的 Engine，避免 Vite 热更叠出第二个。
 */
if (import.meta.hot) {
    import.meta.hot.dispose(() => {
        current.teardown();
    });
}
