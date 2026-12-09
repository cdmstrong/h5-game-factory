/** 关卡定义、主题种子与关卡特性。 */

import { ENEMY_TYPES } from './enemies';
import type { LevelDef, LevelTrait } from './types';

export const LEVEL_TRAITS: readonly LevelTrait[] = [
    { id: 'none', name: '标准', icon: '⚖', desc: '无特殊规则',
      zombieSpeedMul: 1, expMul: 1, leakDamage: 1, startGold: 0 },
    { id: 'frozen', name: '冰冻路面', icon: '🧊', desc: '僵尸滑行减速 15%，但成群出现',
      zombieSpeedMul: 0.85, expMul: 1.2, leakDamage: 1, startGold: 0 },
    { id: 'ember', name: '灼热沥青', icon: '🔥', desc: '僵尸加速 10%，击杀经验 +30%',
      zombieSpeedMul: 1.1, expMul: 1.3, leakDamage: 1, startGold: 0 },
    { id: 'fortified', name: '加固防线', icon: '🛡', desc: '开局 +15 金币，漏怪扣 2 生命',
      zombieSpeedMul: 1, expMul: 1, leakDamage: 2, startGold: 15 },
    { id: 'bloodmoon', name: '血月狂潮', icon: '🌙', desc: '击杀经验 ×1.5，漏怪扣 2 生命',
      zombieSpeedMul: 1.05, expMul: 1.5, leakDamage: 2, startGold: 0 },
] as const;

export function levelTrait(id: string): LevelTrait {
    return LEVEL_TRAITS.find((t) => t.id === id) ?? LEVEL_TRAITS[0]!;
}

/** 关卡主题种子：每关只写这一行，其余全部由公式生成 */
type LevelSeed = {
    name: string;
    bg: string;
    road: string;
    line: string;
    featured: string[];
    difficulty?: number;
    trait?: string;
};

/** 20 关主题表：加新关 = 加一行 */
const LEVEL_SEEDS: readonly LevelSeed[] = [
    { name: '黄昏公路', bg: '#1a0f0b', road: '#5d362c', line: '#f0ac1e', featured: [], trait: 'none' },
    { name: '寒霜高速', bg: '#0b1420', road: '#2e4358', line: '#9fd8ff', featured: ['runner', 'shield'], trait: 'frozen' },
    { name: '熔岩干线', bg: '#140505', road: '#4a1d14', line: '#ff8a3a', featured: ['brute', 'toxic'], trait: 'ember' },
    { name: '毒雾沼泽', bg: '#0a1408', road: '#2a3d1e', line: '#c8ff4a', featured: ['toxic', 'splitter'], trait: 'fortified' },
    { name: '钢铁废墟', bg: '#121418', road: '#3a3f46', line: '#c7ced2', featured: ['brute', 'shield'], trait: 'bloodmoon' },
    { name: '血月荒原', bg: '#180a0a', road: '#3d1a1a', line: '#ff5a5a', featured: ['runner', 'splitter'], trait: 'none' },
    { name: '酸雨隧道', bg: '#0e1208', road: '#2d3d20', line: '#a8d94a', featured: ['toxic', 'runner'], trait: 'ember' },
    { name: '极夜冰原', bg: '#060a12', road: '#1e2d42', line: '#7ec8ff', featured: ['shield', 'brute'], trait: 'frozen' },
    { name: '黄沙古道', bg: '#171208', road: '#4a3d1e', line: '#ffd75e', featured: ['splitter', 'shield'], trait: 'fortified' },
    { name: '霓虹都市', bg: '#0c0a18', road: '#2a2350', line: '#b487ff', featured: ['runner', 'brute'], trait: 'bloodmoon' },
    { name: '腐朽林地', bg: '#0d1206', road: '#2e3d1a', line: '#9db98a', featured: ['toxic', 'splitter'], trait: 'ember' },
    { name: '熔火之心', bg: '#1a0805', road: '#5a2010', line: '#ff8a3a', featured: ['brute', 'toxic'], trait: 'ember' },
    { name: '静默雪谷', bg: '#0a1016', road: '#26364a', line: '#bfe0ff', featured: ['shield', 'runner'], trait: 'frozen' },
    { name: '辐射禁区', bg: '#12140a', road: '#3a4020', line: '#e4ff5a', featured: ['toxic', 'brute'], trait: 'bloodmoon' },
    { name: '深渊峡谷', bg: '#08080f', road: '#1a1a30', line: '#8a7aff', featured: ['splitter', 'shield'], trait: 'none' },
    { name: '赤沙暴市', bg: '#160c06', road: '#4a2a18', line: '#ffab5a', featured: ['runner', 'toxic'], trait: 'fortified' },
    { name: '冰封炼狱', bg: '#0a0e18', road: '#22304a', line: '#6ab8ff', featured: ['brute', 'shield'], trait: 'frozen' },
    { name: '瘟疫之城', bg: '#0e1408', road: '#2a3a1e', line: '#b0e84a', featured: ['toxic', 'runner'], trait: 'ember' },
    { name: '钢铁洪流', bg: '#101318', road: '#30363e', line: '#d6ecff', featured: ['brute', 'runner'], trait: 'fortified' },
    { name: '终末王座', bg: '#12060c', road: '#3d1428', line: '#ff5a8a', featured: ['brute', 'splitter'], trait: 'bloodmoon' },
];

function buildLevel(id: number, seed: LevelSeed): LevelDef {
    const edgeRed = seed.line;
    const edgeWhite = '#e8e4da';
    const featuredMul: Record<string, number> = {};
    for (const enemy of ENEMY_TYPES) {
        featuredMul[enemy.id] = seed.featured.includes(enemy.id) ? 1.6 : 0.8;
    }
    const legacy: Record<number, { waves: number; hpMul: number; speedMul: number; starReward: number }> = {
        1: { waves: 10, hpMul: 1, speedMul: 1, starReward: 4 },
        2: { waves: 12, hpMul: 1.55, speedMul: 1.18, starReward: 6 },
        3: { waves: 15, hpMul: 2.3, speedMul: 1.35, starReward: 8 },
        4: { waves: 16, hpMul: 3.2, speedMul: 1.5, starReward: 10 },
    };
    const legacyDef = legacy[id];
    return {
        id,
        name: seed.name,
        waves: legacyDef?.waves ?? 8 + id * 2,
        hpMul: legacyDef?.hpMul ?? 3.2 + (id - 4) * 0.85,
        speedMul: legacyDef?.speedMul ?? 1.5 + (id - 4) * 0.1,
        starReward: legacyDef?.starReward ?? 4 + id * 2,
        palette: {
            bg: seed.bg, road: seed.road, line: seed.line,
            edgeRed, edgeWhite,
        },
        weightMul: featuredMul,
        trait: seed.trait ?? 'none',
        featuredEnemies: seed.featured,
    };
}

export const LEVELS: readonly LevelDef[] = LEVEL_SEEDS.map((seed, i) => buildLevel(i + 1, seed));

/** 第 1/2/3 关保留手调色板精确值（与已上线版本一致） */
export function levelDef(id: number): LevelDef {
    const def = LEVELS.find((l) => l.id === id) ?? LEVELS[0]!;
    if (id === 1) {
        return { ...def, palette: { bg: '#1a0f0b', road: '#5d362c', line: '#f0ac1e', edgeRed: '#e0332a', edgeWhite: '#f4efe6' } };
    }
    if (id === 2) {
        return { ...def, palette: { bg: '#0b1420', road: '#2e4358', line: '#9fd8ff', edgeRed: '#4f8fc0', edgeWhite: '#e8f4ff' } };
    }
    if (id === 3) {
        return { ...def, palette: { bg: '#140505', road: '#4a1d14', line: '#ff8a3a', edgeRed: '#ff4a2a', edgeWhite: '#ffd0a0' } };
    }
    return def;
}
