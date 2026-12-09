/** 节奏与倍率。 */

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
