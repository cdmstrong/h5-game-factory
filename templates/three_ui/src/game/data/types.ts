/** 静态配置类型。 */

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
