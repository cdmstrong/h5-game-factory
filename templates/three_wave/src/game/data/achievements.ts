/** 成就定义。 */

import type { Achievement } from './types';

export const ACHIEVEMENTS: readonly Achievement[] = [
    { id: 'first_blood', name: '初次防卫', icon: '🩸', desc: '单局击杀达到 10', reward: 2,
      check: (s) => s.score >= 10 },
    { id: 'century', name: '百人斩', icon: '🗡', desc: '单局击杀达到 100', reward: 6,
      check: (s) => s.score >= 100 },
    { id: 'wave10', name: '坚守十波', icon: '🏰', desc: '抵达第 10 波', reward: 6,
      check: (s) => s.wave >= 10 },
    { id: 'endless20', name: '无尽行者', icon: '♾', desc: '无尽模式抵达第 20 波', reward: 10,
      check: (s) => s.endless && s.wave >= 20 },
    { id: 'lv8', name: '武器大师', icon: '⚙', desc: '单局武器等级达到 8', reward: 4,
      check: (s) => s.level >= 8 },
    { id: 'boss5', name: '弑君者', icon: '👑', desc: '击败 5 只尸潮领主（累计）', reward: 8,
      check: (s) => s.killsTotal >= 5 },
];
