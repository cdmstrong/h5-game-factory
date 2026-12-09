/** 随机事件。 */

import type { EventConfig } from './types';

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
