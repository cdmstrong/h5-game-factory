/** 客流升级曲线。 */

import type { UpgradeConfig } from './types';

export const UPGRADES: readonly UpgradeConfig[] = [
    { from: 1, cost: 200, trafficMultiplier: 1.35 },
    { from: 2, cost: 520, trafficMultiplier: 1.4 },
    { from: 3, cost: 1300, trafficMultiplier: 1.5 },
    { from: 4, cost: 3200, trafficMultiplier: 1.6 },
] as const;

export const MAX_LEVEL = 5;

export function findUpgrade(level: number): UpgradeConfig | undefined {
    return UPGRADES.find((u) => u.from === level);
}
