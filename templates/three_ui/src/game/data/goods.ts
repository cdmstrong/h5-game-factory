/** 商品与展台配置。 */

import type { GoodsConfig } from './types';

export const GOODS: readonly GoodsConfig[] = [
    { id: 'bread', name: '面包', cost: 5, price: 11, stockCap: 60, slot: 0, unlockRep: 0, color: 0xe0a458 },
    { id: 'milk', name: '牛奶', cost: 9, price: 20, stockCap: 45, slot: 1, unlockRep: 8, color: 0xe8eef8 },
    { id: 'cake', name: '蛋糕', cost: 22, price: 52, stockCap: 24, slot: 2, unlockRep: 25, color: 0xf07a9c },
    { id: 'wine', name: '红酒', cost: 48, price: 118, stockCap: 14, slot: 3, unlockRep: 60, color: 0x9c3b52 },
] as const;

/** 展台数量（= 3D 场景里摆放的台位数） */
export const SLOT_COUNT = GOODS.length;

export function findGoods(id: string): GoodsConfig | undefined {
    return GOODS.find((g) => g.id === id);
}

export function goodsBySlot(slot: number): GoodsConfig | undefined {
    return GOODS.find((g) => g.slot === slot);
}
