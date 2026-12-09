/** 节奏与倍率。 */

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
