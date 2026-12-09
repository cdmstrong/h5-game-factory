/** 政策卡。 */

import type { PolicyConfig } from './types';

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

export function findPolicy(id: string): PolicyConfig | undefined {
    return POLICIES.find((p) => p.id === id);
}
