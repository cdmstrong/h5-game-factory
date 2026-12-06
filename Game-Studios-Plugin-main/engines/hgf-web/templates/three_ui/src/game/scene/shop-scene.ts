import * as THREE from 'three';
import type { ThreeRuntime } from '../../framework/hgf/render-three/three-runtime';
import { GOODS, SLOT_COUNT } from '../data/game-data';
import type { GameSnapshot, GoodsView } from '../domain/shop-state';

/**
 * 3D 商店场景。
 *
 * 只负责"把状态画出来"，不含任何计算：
 *   - 每个展台一个 box，颜色来自 goods.color
 *   - 未解锁的展台变暗且不可点
 *   - 库存为 0 时变灰
 *
 * 与 UI 的分工：UI 点按钮 → dispatch(command) → 状态变 → 这里 `applySnapshot()`。
 */
export type ShopScene = {
    /** 展台编号 → mesh，供拾取反查 */
    slots: Map<number, THREE.Mesh>;
    /** 应用一帧快照 */
    applySnapshot(snapshot: GameSnapshot): void;
    /** 每帧动画（浮动、旋转） */
    update(delta: number, elapsed: number): void;
    dispose(): void;
};

const SLOT_SPACING = 2.2;

export function createShopScene(runtime: ThreeRuntime): ShopScene {
    const { scene } = runtime;

    // —— 灯光
    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1b2430, 0.75));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    // —— 地面
    const floorGeo = new THREE.PlaneGeometry(30, 30);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x161f2b, roughness: 0.95 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.name = 'floor';
    scene.add(floor);

    // —— 背景柱阵（只为目检透视与深度）
    const pillarGeo = new THREE.BoxGeometry(0.3, 3, 0.3);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x223142, roughness: 0.8 });
    for (let i = 0; i < 10; i += 1) {
        const pillar = new THREE.Mesh(pillarGeo, pillarMat);
        const angle = (i / 10) * Math.PI * 2;
        pillar.position.set(Math.cos(angle) * 8.5, 1.5, Math.sin(angle) * 8.5 - 2);
        scene.add(pillar);
    }

    // —— 柜台
    const counterGeo = new THREE.BoxGeometry(SLOT_COUNT * SLOT_SPACING + 1.4, 0.35, 2.4);
    const counterMat = new THREE.MeshStandardMaterial({ color: 0x2a3a4d, roughness: 0.7 });
    const counter = new THREE.Mesh(counterGeo, counterMat);
    counter.position.set(0, 0.175, 0);
    counter.name = 'counter';
    scene.add(counter);

    // —— 每个展台一个商品方块
    const slots = new Map<number, THREE.Mesh>();
    const baseMeshes: THREE.Mesh[] = [];

    for (const goods of GOODS) {
        const geo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
        // roughness 调高、metalness 调低：默认参数 + 强光会让浅色商品
        // 被高光冲成白色，看起来"颜色不对"（实测踩到）
        const mat = new THREE.MeshStandardMaterial({
            color: goods.color,
            roughness: 0.85,
            metalness: 0.02,
        });
        const mesh = new THREE.Mesh(geo, mat);
        const x = (goods.slot - (SLOT_COUNT - 1) / 2) * SLOT_SPACING;
        mesh.position.set(x, 0.83, 0);
        mesh.name = `goods:${goods.id}`;
        scene.add(mesh);
        slots.set(goods.slot, mesh);
        baseMeshes.push(mesh);
    }

    // 展台底座的标签柱（让玩家知道点哪）
    for (const goods of GOODS) {
        const x = (goods.slot - (SLOT_COUNT - 1) / 2) * SLOT_SPACING;
        const plateGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24);
        const plateMat = new THREE.MeshStandardMaterial({ color: 0x35485e, roughness: 0.6 });
        const plate = new THREE.Mesh(plateGeo, plateMat);
        plate.position.set(x, 0.39, 0);
        scene.add(plate);
    }

    // 记录每个 mesh 的基础状态，applySnapshot 时按状态改色/改透明度
    const baseColors = new Map<string, THREE.Color>();
    for (const goods of GOODS) baseColors.set(goods.id, new THREE.Color(goods.color));

    let lastSnapshot: GameSnapshot | null = null;

    const applySnapshot = (snapshot: GameSnapshot): void => {
        lastSnapshot = snapshot;
        for (const view of snapshot.goods) {
            const mesh = slots.get(view.slot);
            if (!mesh) continue;

            const mat = mesh.material as THREE.MeshStandardMaterial;
            const base = baseColors.get(view.id) ?? new THREE.Color(0xffffff);

            if (!view.unlocked) {
                // 未解锁：暗灰 + 半透明
                mat.color.setHex(0x2c3a4a);
                mat.opacity = 0.35;
                mat.transparent = true;
                mesh.scale.setScalar(0.72);
            } else if (view.stock <= 0) {
                // 解锁但缺货：保留本色但压暗
                mat.color.copy(base).multiplyScalar(0.35);
                mat.opacity = 1;
                mat.transparent = false;
                mesh.scale.setScalar(0.92);
            } else {
                mat.color.copy(base);
                mat.opacity = 1;
                mat.transparent = false;
                mesh.scale.setScalar(1);
            }
            mat.needsUpdate = true;
        }
    };

    const update = (delta: number, elapsed: number): void => {
        // 每个商品轻微上下浮动 + 自转，便于看出这是个"可交互的 3D 场景"
        for (const goods of GOODS) {
            const mesh = slots.get(goods.slot);
            if (!mesh) continue;
            const phase = goods.slot * 0.7;
            mesh.rotation.y += delta * 0.45;
            mesh.position.y = 0.83 + Math.sin(elapsed * 1.3 + phase) * 0.06;
        }

        // 有售出时给最近成交的展台一个高亮脉冲
        const lastSlot = lastSnapshot?.lastSoldSlot;
        if (lastSlot !== null && lastSlot !== undefined) {
            const mesh = slots.get(lastSlot);
            if (mesh) {
                const mat = mesh.material as THREE.MeshStandardMaterial;
                const pulse = 0.5 + 0.5 * Math.sin(elapsed * 6);
                mat.emissive.setHex(0x2a6b8f);
                mat.emissiveIntensity = 0.25 + pulse * 0.5;
            }
        }
    };

    const dispose = (): void => {
        slots.clear();
        baseMeshes.length = 0;
        baseColors.clear();
        lastSnapshot = null;
        // 具体资源释放交给 runtime.dispose()（它遍历 scene 释放 geometry/material）
    };

    return { slots, applySnapshot, update, dispose };
}

/** 从快照里找出某个 slot 对应的商品视图 */
export function goodsAtSlot(snapshot: GameSnapshot, slot: number): GoodsView | undefined {
    return snapshot.goods.find((g) => g.slot === slot);
}
