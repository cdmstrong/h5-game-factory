/** 平衡参数与成长曲线。 */

import { BALANCE } from './balance-core';

/** 工坊价格 = base + level*step（模块与科研升级共用同一价格曲线） */
export function moduleCost(level: number): number {
    return BALANCE.researchCostBase + level * BALANCE.researchCostStep + 1;
}

/** 小怪血量倍率 = 关卡难度 × 波次成长。 */
export function enemyHpMulFor(levelHpMul: number, wave: number, totalWaves = 0): number {
    const span = totalWaves > 1 ? totalWaves - 1 : BALANCE.enemyHpEndlessSpan;
    const perWave = Math.pow(BALANCE.enemyHpEndMul, 1 / span);
    return Math.max(0.1, levelHpMul) * Math.pow(perWave, Math.max(0, wave - 1));
}

/** 小怪速度倍率 = 关卡速度 × 波次成长（有上限，避免后期玩家完全来不及反应） */
export function enemySpeedMulFor(levelSpeedMul: number, wave: number): number {
    const grown = Math.min(BALANCE.enemySpeedWaveCap, Math.max(0, wave - 1) * BALANCE.enemySpeedWaveGrowth);
    return Math.max(0.1, levelSpeedMul) * (1 + grown);
}
