/** 静态配置类型。 */

export type PolicyConfig = {
    id: string;
    name: string;
    /** 施政描述（展示用） */
    desc: string;
    /** 一次性财政成本 */
    cost: number;
    /** 每月持续效果 */
    perMonth: {
        coins?: number;
        approval?: number;
        growth?: number;
        /** 每月固定支出（如补贴） */
        upkeep?: number;
    };
    /** 需要的最低民意（民意低于此值时政策失效并警告） */
    minApproval?: number;
    /** 需要的城市等级 */
    minLevel?: number;
    /** 互斥的政策（同一时间只能开一个） */
    conflictsWith?: readonly string[];
};

export type EventConfig = {
    id: string;
    /** 触发条件（每月月初检查） */
    when: {
        minApproval?: number;
        maxApproval?: number;
        minCoins?: number;
        maxCoins?: number;
        minLevel?: number;
        /** 概率（0-1），默认 1 */
        chance?: number;
        /** 只触发一次 */
        once?: boolean;
    };
    title: string;
    text: string;
    /** 事件影响 */
    effect: {
        coins?: number;
        approval?: number;
    };
};
