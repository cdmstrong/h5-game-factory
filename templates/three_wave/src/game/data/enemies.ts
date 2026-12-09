/** 怪物、精英词条、BOSS 数据与成长公式。 */

import { BALANCE } from './balance-core';
import { enemyHpMulFor } from './balance';
import type { EnemyType, EliteAffix } from './types';

/** 9 种小怪：外观（皮肤/衣服/标识色）+ 机制都不同 */
export const ENEMY_TYPES: readonly EnemyType[] = [
    { id: 'walker', name: '行尸', trait: 'plain', weight: 0.26, scale: 1,
        skin: '#8fb56a', body: '#4a6b3a', accent: '#7a2b22',
        hp: 2, speedMin: 2.2, speedMax: 3.4, exp: 1, minWave: 1, mechanic: 0 },
    { id: 'runner', name: '疾行尸', trait: 'fast', weight: 0.15, scale: 0.82,
        skin: '#c8e86a', body: '#5f7a2e', accent: '#f0f59c',
        hp: 1, speedMin: 4.6, speedMax: 6.2, exp: 1, minWave: 1, mechanic: 0 },
    { id: 'brute', name: '装甲尸', trait: 'armored', weight: 0.13, scale: 1.38,
        skin: '#8b8f86', body: '#3b4140', accent: '#c7ced2',
        hp: 6, speedMin: 1.4, speedMax: 2.1, exp: 2, minWave: 2, mechanic: 0.5 },
    { id: 'toxic', name: '毒爆尸', trait: 'toxic', weight: 0.09, scale: 1.05,
        skin: '#a8d94a', body: '#4d7022', accent: '#e4ff5a',
        hp: 3, speedMin: 2.0, speedMax: 3.0, exp: 2, minWave: 3, mechanic: BALANCE.toxicDuration },
    { id: 'splitter', name: '裂变尸', trait: 'splitter', weight: 0.08, scale: 1.12,
        skin: '#b487d8', body: '#5b3675', accent: '#e8b9ff',
        hp: 4, speedMin: 1.9, speedMax: 2.8, exp: 2, minWave: 3, mechanic: 2 },
    { id: 'shield', name: '盾卫尸', trait: 'shielded', weight: 0.08, scale: 1.16,
        skin: '#7ea8c9', body: '#2d4a63', accent: '#d6ecff',
        hp: 3, speedMin: 1.7, speedMax: 2.4, exp: 2, minWave: 4, mechanic: BALANCE.shieldHits },
    { id: 'bomber', name: '投弹尸', trait: 'bomber', weight: 0.08, scale: 1.0,
        skin: '#d8b487', body: '#7a5a2e', accent: '#ffd05a',
        hp: 4, speedMin: 1.2, speedMax: 1.6, exp: 3, minWave: 6, mechanic: 4.0 },
    { id: 'charger', name: '冲锋尸', trait: 'charger', weight: 0.07, scale: 1.08,
        skin: '#e07a5a', body: '#7a2e1d', accent: '#ffb0a0',
        hp: 3, speedMin: 1.6, speedMax: 2.0, exp: 3, minWave: 6, mechanic: -15 },
    { id: 'hauler', name: '驮尸', trait: 'hauler', weight: 0.06, scale: 1.45,
        skin: '#9a7ab0', body: '#4a2a5f', accent: '#e0c0ff',
        hp: 8, speedMin: 1.1, speedMax: 1.5, exp: 4, minWave: 7, mechanic: 2 },
] as const;

export const BOSS_TYPE: EnemyType = {
    id: 'boss', name: '尸潮领主', trait: 'boss', weight: 0, scale: 2.3,
    skin: '#d86a5a', body: '#4a1d1a', accent: '#ffd05a',
    hp: 60, speedMin: 1.0, speedMax: 1.4, exp: 8, minWave: BALANCE.bossEvery, mechanic: 4.5,
};

/** 精英词条：第 4 波起小怪随机带 1 个，高波率可叠 2 个 */
export const ELITE_AFFIXES: readonly EliteAffix[] = [
    { id: 'swift', name: '迅捷', icon: '💨', color: '#f0f59c', minWave: 4, weight: 0.25,
      hpMul: 1, speedMul: 1.5, shieldAdd: 0, expMul: 2, goldMul: 2 },
    { id: 'bulwark', name: '铁壁', icon: '🛡', color: '#c7ced2', minWave: 4, weight: 0.25,
      hpMul: 2.2, speedMul: 0.85, shieldAdd: 2, expMul: 2, goldMul: 2 },
    { id: 'venom', name: '剧毒', icon: '☣', color: '#c8ff4a', minWave: 5, weight: 0.2,
      hpMul: 1.4, speedMul: 1.1, shieldAdd: 0, expMul: 2, goldMul: 2 },
    { id: 'vampire', name: '嗜血', icon: '🩸', color: '#ff5a5a', minWave: 6, weight: 0.15,
      hpMul: 1.8, speedMul: 1.2, shieldAdd: 0, expMul: 2, goldMul: 2 },
    { id: 'gilded', name: '鎏金', icon: '💰', color: '#ffd75e', minWave: 5, weight: 0.15,
      hpMul: 1.3, speedMul: 1, shieldAdd: 0, expMul: 3, goldMul: 4 },
] as const;

/**
 * BOSS 血量：基础 + 波次成长，再乘**当前波的小怪血量倍率**。
 * 与同波小怪共用 enemyHpMulFor()，保证 BOSS 永远比杂兵厚一档。
 */
export function bossHpFor(wave: number, levelHpMul = 1, endless = false, totalWaves = 0): number {
    const base = BOSS_TYPE.hp + wave * BALANCE.bossHpPerWave;
    const enemyScale = Math.pow(enemyHpMulFor(levelHpMul, wave, totalWaves), BALANCE.bossHpMulExp);
    const quad = endless ? Math.max(0, wave - 10) ** 2 * BALANCE.bossHpEndlessQuad : 0;
    return Math.round(base * Math.max(1, enemyScale) + quad);
}

export function enemiesForWave(wave: number): readonly EnemyType[] {
    return ENEMY_TYPES.filter((type) => type.minWave <= wave);
}
