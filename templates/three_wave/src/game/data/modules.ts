/** 工坊永久模块：与关卡内局内升级零重叠的底层规则强化（跨局保留）。 */

import type { ModuleConfig } from './types';

export const MODULES: readonly ModuleConfig[] = [
    { key: 'critDmg', icon: '💢', name: '暴击倍率', max: 4, value: 0.5,
      desc: '暴击伤害从 ×2 提升到 ×2.5/×3/…' },
    { key: 'bulletSize', icon: '⚪', name: '重装弹体', max: 4, value: 0.35,
      desc: '子弹变粗变大，命中判定更宽' },
    { key: 'goldGain', icon: '💰', name: '赏金猎手', max: 4, value: 0.25,
      desc: '击杀金币 +25%，更快攒波间商店' },
    { key: 'expGain', icon: '📘', name: '战术教材', max: 4, value: 0.2,
      desc: '击杀经验 +20%，更快升级三选一' },
    { key: 'toxicRes', icon: '😷', name: '防毒面具', max: 3, value: 0.3,
      desc: '毒雾减速效果减弱 30%/60%/90%' },
    { key: 'shieldCap', icon: '🛡', name: '盾牌仓库', max: 3, value: 1,
      desc: '护盾可同时持有 +1 个（商店买更多）' },
    { key: 'startLife', icon: '❤', name: '装甲板', max: 3, value: 1,
      desc: '初始生命 +1，容错更高' },
    { key: 'startDamage', icon: '🔧', name: '枪管校准', max: 3, value: 1,
      desc: '开局基础伤害 +1，前期更好清怪' },
] as const;
