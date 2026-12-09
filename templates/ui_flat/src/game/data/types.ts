/** 静态配置类型。 */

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
