/** 节奏与倍率。 */

export const BALANCE = {
    /** 每个 tick 代表一个月 */
    secondsPerMonth: 4,
    /** 初始财政（万） */
    startCoins: 50,
    /** 基础税收（万/月），随人口增长 */
    baseTaxPerMonth: 8,
    /** 每点人口指数对应的额外税收 */
    taxPerGrowth: 2,
    /** 初始民意（0-100） */
    startApproval: 60,
    /** 民意自然回落（月） */
    approvalDecay: 1,
    /** 民意低于此值连续 3 个月 → 弹劾（游戏结束） */
    impeachmentApproval: 15,
    /** 弹劾判定需要的连续低民意月数 */
    impeachmentMonths: 3,
    /** 城市升级需要的累计建设点 */
    levelUpGrowth: [30, 80, 160, 300, 500] as const,
    /** 离线最多结算多少个月 */
    maxOfflineMonths: 720,
    /** 一年 12 个月 */
    monthsPerYear: 12,
} as const;
