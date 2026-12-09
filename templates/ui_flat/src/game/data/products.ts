/** 商品配置。 */

import type { ProductConfig } from './types';

export const PRODUCTS: readonly ProductConfig[] = [
    {
        id: 'apple',
        name: '苹果',
        cost: 4,
        price: 7,
        produceCost: 1,
        produceAmount: 1,
        stockCap: 120,
        unlockLevel: 1,
    },
    {
        id: 'bread',
        name: '面包',
        cost: 9,
        price: 16,
        produceCost: 2,
        produceAmount: 1,
        stockCap: 80,
        unlockLevel: 2,
    },
    {
        id: 'tea',
        name: '灵茶',
        cost: 26,
        price: 48,
        produceCost: 3,
        produceAmount: 1,
        stockCap: 40,
        unlockLevel: 3,
    },
] as const;

export function findProduct(id: string): ProductConfig | undefined {
    return PRODUCTS.find((p) => p.id === id);
}
