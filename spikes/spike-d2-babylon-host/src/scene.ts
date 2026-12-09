/**
 * Spike D2 的验证场景。
 *
 * 只搭最少的几样东西，刚好够验 9 项：
 *   - 一个可拾取的 box（验 scene.pick）
 *   - 一个 thinInstances 组（验实例化 + 实例颜色，对应 Three 的 InstancedMesh）
 *   - 一个用于投影的锚点（验 Vector3.Project 与 DOM 覆盖层对齐）
 *   - 一个 DOM 覆盖层按钮（验拾取不被 DOM 抢走 / 也不穿透）
 */

import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { BabylonHost } from './babylon-host';
import { probe } from './probe/registry';

export type SpikeScene = {
    /** 拾取用的 box */
    pickable: Mesh;
    /** 投影锚点（box 顶部中心） */
    anchor: Vector3;
    teardown(): void;
};

export function buildSpikeScene(host: BabylonHost): SpikeScene {
    const { scene } = host;

    // —— 1. 可拾取 box
    const pickable = MeshBuilder.CreateBox('pickable-box', { size: 1.4 }, scene);
    pickable.position = new Vector3(0, 0.7, 0);
    const mat = new StandardMaterial('pickable-mat', scene);
    mat.diffuseColor = new Color3(0.33, 0.76, 0.94);
    pickable.material = mat;

    // —— 2. thinInstances：一颗球铺 200 个实例，颜色按索引渐变
    const base = MeshBuilder.CreateSphere('instanced-sphere', { diameter: 0.16, segments: 6 }, scene);
    base.isVisible = false;
    const instMat = new StandardMaterial('instanced-mat', scene);
    instMat.diffuseColor = new Color3(1, 1, 1);
    base.material = instMat;

    const count = 200;
    const colors = new Float32Array(count * 4);
    const matrices = new Float32Array(count * 16);
    for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2;
        const radius = 3.2;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        // 列主序的平移矩阵
        const m = matrices.subarray(i * 16, i * 16 + 16);
        m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
        m[12] = x; m[13] = 0.35 + (i % 5) * 0.06; m[14] = z;

        colors[i * 4] = (i % 7) / 7;
        colors[i * 4 + 1] = 0.6;
        colors[i * 4 + 2] = 1 - (i % 7) / 7;
        colors[i * 4 + 3] = 1;
    }
    base.thinInstanceSetBuffer('matrix', matrices, 16, true);
    base.thinInstanceSetBuffer('color', colors, 4, true);
    // StandardMaterial 没有 useVertexColor；thinInstance 的 color buffer 由材质自动乘上
    instMat.specularColor = new Color3(0.1, 0.1, 0.1);

    probe.pass('thinInstances 建立', `${count} 个实例，带实例颜色`);

    // —— 3. 投影锚点
    const anchor = new Vector3(0, 1.5, 0);

    // —— 4. DOM 覆盖层（模拟 HUD），带一个按钮
    const overlay = document.createElement('div');
    overlay.dataset.testid = 'dom-overlay';
    overlay.style.cssText = [
        'position:absolute',
        'left:16px',
        'top:16px',
        'display:flex',
        'gap:8px',
        'align-items:center',
        'padding:8px 12px',
        'border-radius:10px',
        'background:rgba(15,23,42,.82)',
        'color:#e2e8f0',
        'font:14px/1.4 system-ui,sans-serif',
        'pointer-events:auto',
    ].join(';');
    overlay.innerHTML = '<span data-testid="overlay-label">coins 10</span>';
    const button = document.createElement('button');
    button.dataset.testid = 'buy-button';
    button.textContent = '+1';
    button.style.cssText = 'pointer-events:auto;cursor:pointer;border:0;border-radius:6px;padding:2px 10px;background:#38bdf8;color:#0b1220;font:600 13px system-ui';
    overlay.appendChild(button);
    host.engine.getRenderingCanvas()?.parentElement?.appendChild(overlay);

    let coins = 10;
    const onBuy = (): void => {
        coins += 1;
        const label = overlay.querySelector('[data-testid="overlay-label"]');
        if (label) label.textContent = `coins ${coins}`;
        probe.pass('DOM 覆盖层按钮可用', `coins=${coins}`);
    };
    button.addEventListener('click', onBuy);

    return {
        pickable,
        anchor,
        teardown: () => {
            button.removeEventListener('click', onBuy);
            overlay.remove();
            base.dispose();
            pickable.dispose();
            mat.dispose();
            instMat.dispose();
        },
    };
}
