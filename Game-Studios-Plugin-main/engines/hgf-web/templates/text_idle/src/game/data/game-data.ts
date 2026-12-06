/**
 * 静态配置：市长养成日记的数值表。
 *
 * 核心循环：
 *   每个月（tick）→ 税收入账 → 施政决策（政策卡）→ 民意/财政/建设变化 → 触发事件
 *
 * 玩家目标：民意不崩、财政不炸、把城市等级推上去。
 */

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

export const POLICIES: readonly PolicyConfig[] = [
    {
        id: 'tax_cut',
        name: '减税惠民',
        desc: '税率下调，市民叫好但财政吃紧',
        cost: 0,
        perMonth: { coins: -4, approval: +3 },
        minApproval: 0,
    },
    {
        id: 'metro',
        name: '地铁扩建',
        desc: '大工程，花钱但拉动建设与人气',
        cost: 30,
        perMonth: { coins: -6, approval: +1, growth: +3 },
        minApproval: 30,
        conflictsWith: ['austerity'],
    },
    {
        id: 'welfare',
        name: '全民福利',
        desc: '发钱最直接，民意涨得快也花得快',
        cost: 10,
        perMonth: { coins: -8, approval: +5 },
        minApproval: 0,
        conflictsWith: ['austerity'],
    },
    {
        id: 'austerity',
        name: '紧缩开支',
        desc: '省下每一分钱，市民不太高兴',
        cost: 0,
        perMonth: { coins: +5, approval: -2 },
        minApproval: 20,
        conflictsWith: ['metro', 'welfare'],
    },
    {
        id: 'tourism',
        name: '文旅名片',
        desc: '打造网红城市，来的人多了税也多了',
        cost: 20,
        perMonth: { coins: +3, approval: +1, growth: +1 },
        minLevel: 2,
    },
    {
        id: 'smart_city',
        name: '智慧城市',
        desc: '数字化治理，效率提升一切',
        cost: 60,
        perMonth: { coins: +2, approval: +2, growth: +2 },
        minLevel: 3,
    },
] as const;

export const EVENTS: readonly EventConfig[] = [
    {
        id: 'rain_flood',
        when: { chance: 0.08 },
        title: '暴雨内涝',
        text: '连续强降雨，多个路段积水，市民在社交平台吐槽排水系统。',
        effect: { approval: -4, coins: -3 },
    },
    {
        id: 'viral_hit',
        when: { chance: 0.06, minApproval: 40 },
        title: '城市出圈',
        text: '一段城市宣传视频意外走红，游客涌入，好評如潮。',
        effect: { approval: +6, coins: +8 },
    },
    {
        id: 'budget_surge',
        when: { chance: 0.05, minCoins: 200 },
        title: '上级拨款',
        text: '省里肯定了你的施政成效，专项拨款到账。',
        effect: { coins: +40 },
    },
    {
        id: 'protest',
        when: { maxApproval: 25, chance: 0.3 },
        title: '市民集会',
        text: '市民自发在市政厅前集会，要求改善民生。',
        effect: { approval: -3 },
    },
    {
        id: 'first_month',
        when: { once: true },
        title: '就职演讲',
        text: '你在市政厅发表了就职演讲："让这座城市，配得上每一个努力生活的人。" 台下掌声雷动。',
        effect: { approval: +5 },
    },
    {
        id: 'level3_boom',
        when: { minLevel: 3, chance: 0.15 },
        title: '跨国企业落户',
        text: '一家跨国企业宣布把区域总部设在你规划的新区。',
        effect: { coins: +30, approval: +4 },
    },
] as const;

export const CITY_LEVELS = ['小镇', '县城', '地级市', '省会', '一线城市', '国际都会'] as const;

export function findPolicy(id: string): PolicyConfig | undefined {
    return POLICIES.find((p) => p.id === id);
}

/** 校验：互斥关系要对称，等级门槛的索引要存在 */
export function validateConfig(): string[] {
    const errors: string[] = [];
    const ids = new Set(POLICIES.map((p) => p.id));

    for (const policy of POLICIES) {
        for (const other of policy.conflictsWith ?? []) {
            if (!ids.has(other)) errors.push(`${policy.name} 互斥了不存在的政策：${other}`);
            const otherPolicy = findPolicy(other);
            if (otherPolicy && !(otherPolicy.conflictsWith ?? []).includes(policy.id)) {
                errors.push(`互斥关系不对称：${policy.id} ↔ ${other}`);
            }
        }
    }

    for (const event of EVENTS) {
        if (event.when.minLevel !== undefined && event.when.minLevel >= CITY_LEVELS.length) {
            errors.push(`事件 ${event.id} 的等级门槛越界`);
        }
    }
    return errors;
}
