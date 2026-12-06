/**
 * 静态配置：运行时只读。
 *
 * 四类数值都放这里，页面与 domain 都不许写死：
 *   - BALANCE：节奏与倍率
 *   - PRODUCTS：商品（成本、售价、库存上限）
 *   - UPGRADES：升级曲线
 *   - STRINGS：需要翻译的文案键
 */

export type ProductConfig = {
    id: string;
    name: string;
    cost: number;
    price: number;
    /** 每次生产消耗的库存单位 */
    produceCost: number;
    /** 单次生产产出 */
    produceAmount: number;
    /** 库存上限 */
    stockCap: number;
    /** 解锁需要的等级 */
    unlockLevel: number;
};

export type UpgradeConfig = {
    /** 从哪一级升到哪一级 */
    from: number;
    /** 需要多少金币 */
    cost: number;
    /** 升级后全局售价倍数 */
    priceMultiplier: number;
    /** 升级后全局产量倍数 */
    outputMultiplier: number;
};

export const BALANCE = {
    /** 每天多少秒 */
    secondsPerDay: 20,
    /** 初始金币 */
    startCoins: 100,
    /** 每天固定成本（房租） */
    dailyRent: 12,
    /** 离线最多结算多少秒 */
    maxOfflineSeconds: 8 * 3600,
    /** 每步（1 秒）的自动售出上限 */
    autoSellPerStep: 3,
} as const;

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

export const UPGRADES: readonly UpgradeConfig[] = [
    { from: 1, cost: 150, priceMultiplier: 1.25, outputMultiplier: 1.2 },
    { from: 2, cost: 400, priceMultiplier: 1.3, outputMultiplier: 1.25 },
    { from: 3, cost: 1000, priceMultiplier: 1.4, outputMultiplier: 1.3 },
    { from: 4, cost: 2500, priceMultiplier: 1.5, outputMultiplier: 1.35 },
] as const;

export const MAX_LEVEL = 5;

/** 只读校验：配置表写错了要在启动时就炸，而不是等玩家玩到 */
export function validateConfig(): string[] {
    const errors: string[] = [];
    const ids = new Set<string>();
    for (const p of PRODUCTS) {
        if (ids.has(p.id)) errors.push(`商品 id 重复：${p.id}`);
        ids.add(p.id);
        if (p.price <= p.cost) errors.push(`${p.name} 售价不高于成本，会亏本`);
        if (p.produceAmount <= 0) errors.push(`${p.name} 产量必须为正`);
    }
    // 满级（MAX_LEVEL）不需要升级配置，只需要 1..MAX_LEVEL-1
    const levels = UPGRADES.map((u) => u.from);
    for (let level = 1; level < MAX_LEVEL; level += 1) {
        if (!levels.includes(level)) errors.push(`缺少 ${level} 级的升级配置`);
    }
    return errors;
}

export function findProduct(id: string): ProductConfig | undefined {
    return PRODUCTS.find((p) => p.id === id);
}

export function findUpgrade(level: number): UpgradeConfig | undefined {
    return UPGRADES.find((u) => u.from === level);
}
