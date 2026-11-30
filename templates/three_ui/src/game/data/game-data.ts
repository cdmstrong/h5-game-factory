/**
 * 静态配置：运行时只读。
 *
 * 3D 展示型经营：货架上摆商品，玩家点击 3D 展台进货，客流随时间购买。
 */

export type GoodsConfig = {
    id: string;
    name: string;
    /** 进货单价 */
    cost: number;
    /** 售价 */
    price: number;
    /** 库存上限 */
    stockCap: number;
    /** 3D 展台编号（对应场景里哪个台位） */
    slot: number;
    /** 解锁需要的声望 */
    unlockRep: number;
    /** 展台颜色 */
    color: number;
};

export type UpgradeConfig = {
    from: number;
    cost: number;
    /** 每级提升客流 */
    trafficMultiplier: number;
};

export const BALANCE = {
    /** 初始金币 */
    startCoins: 120,
    /** 初始声望 */
    startRep: 0,
    /** 基础每秒客流（人） */
    baseTraffic: 0.35,
    /** 每个顾客的购买力：会买 min(stock, purchaseAmount) 件 */
    purchaseAmount: 1,
    /** 离线最多结算多少秒 */
    maxOfflineSeconds: 4 * 3600,
    /** 每秒 tick 一次 */
    tickSeconds: 1,
    /** 进货按钮一次买几件 */
    buyBatch: 5,
} as const;

export const GOODS: readonly GoodsConfig[] = [
    { id: 'bread', name: '面包', cost: 5, price: 11, stockCap: 60, slot: 0, unlockRep: 0, color: 0xe0a458 },
    { id: 'milk', name: '牛奶', cost: 9, price: 20, stockCap: 45, slot: 1, unlockRep: 8, color: 0xe8eef8 },
    { id: 'cake', name: '蛋糕', cost: 22, price: 52, stockCap: 24, slot: 2, unlockRep: 25, color: 0xf07a9c },
    { id: 'wine', name: '红酒', cost: 48, price: 118, stockCap: 14, slot: 3, unlockRep: 60, color: 0x9c3b52 },
] as const;

export const UPGRADES: readonly UpgradeConfig[] = [
    { from: 1, cost: 200, trafficMultiplier: 1.35 },
    { from: 2, cost: 520, trafficMultiplier: 1.4 },
    { from: 3, cost: 1300, trafficMultiplier: 1.5 },
    { from: 4, cost: 3200, trafficMultiplier: 1.6 },
];

export const MAX_LEVEL = 5;

/** 展台数量（= 3D 场景里摆放的台位数） */
export const SLOT_COUNT = GOODS.length;

export function findGoods(id: string): GoodsConfig | undefined {
    return GOODS.find((g) => g.id === id);
}

export function findUpgrade(level: number): UpgradeConfig | undefined {
    return UPGRADES.find((u) => u.from === level);
}

export function goodsBySlot(slot: number): GoodsConfig | undefined {
    return GOODS.find((g) => g.slot === slot);
}

/** 配置自检：写错了在启动时就炸，而不是等玩家玩到 */
export function validateConfig(): string[] {
    const errors: string[] = [];
    const ids = new Set<string>();
    const slots = new Set<number>();

    for (const goods of GOODS) {
        if (ids.has(goods.id)) errors.push(`商品 id 重复：${goods.id}`);
        ids.add(goods.id);
        if (slots.has(goods.slot)) errors.push(`展台号重复：${goods.slot}`);
        slots.add(goods.slot);
        if (goods.price <= goods.cost) errors.push(`${goods.name} 售价不高于成本`);
        if (goods.slot < 0 || goods.slot >= SLOT_COUNT) errors.push(`${goods.name} 展台号越界`);
    }

    for (const level of [1, 2]) {
        if (!UPGRADES.some((u) => u.from === level)) errors.push(`缺少 ${level} 级升级配置`);
    }
    return errors;
}
