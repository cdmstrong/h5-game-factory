/** 波次表与波次外推公式。 */

import { BALANCE } from './balance-core';
import type { WaveConfig } from './types';

/** 波次数值：目标击杀数递增，每 5 波 BOSS；超过表长按末行公式外推 */
export const WAVES: readonly WaveConfig[] = [
    { wave: 1, targetKills: 6, spawnInterval: 1.35, batch: 1, boss: false },
    { wave: 2, targetKills: 9, spawnInterval: 1.2, batch: 1, boss: false },
    { wave: 3, targetKills: 12, spawnInterval: 1.05, batch: 2, boss: false },
    { wave: 4, targetKills: 15, spawnInterval: 0.95, batch: 2, boss: false },
    { wave: 5, targetKills: 18, spawnInterval: 0.9, batch: 2, boss: true },
    { wave: 6, targetKills: 20, spawnInterval: 0.85, batch: 2, boss: false },
    { wave: 7, targetKills: 24, spawnInterval: 0.75, batch: 3, boss: false },
    { wave: 8, targetKills: 28, spawnInterval: 0.7, batch: 3, boss: false },
    { wave: 9, targetKills: 32, spawnInterval: 0.65, batch: 3, boss: false },
    { wave: 10, targetKills: 36, spawnInterval: 0.6, batch: 3, boss: true },
] as const;

export function waveConfig(wave: number): WaveConfig {
    const exact = WAVES.find((w) => w.wave === wave);
    if (exact) return exact;
    const base = WAVES[WAVES.length - 1]!;
    const extra = wave - base.wave;
    return {
        wave,
        targetKills: base.targetKills + extra * 5,
        spawnInterval: Math.max(0.38, base.spawnInterval - extra * 0.02),
        batch: Math.min(5, base.batch + Math.floor(extra / 4)),
        boss: wave % BALANCE.bossEvery === 0,
    };
}
