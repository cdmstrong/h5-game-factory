/** 升级曲线。 */

import type { UpgradeConfig } from './types';

export const UPGRADES: readonly UpgradeConfig[] = [
    { from: 1, cost: 150, priceMultiplier: 1.25, outputMultiplier: 1.2 },
    { from: 2, cost: 400, priceMultiplier: 1.3, outputMultiplier: 1.25 },
    { from: 3, cost: 1000, priceMultiplier: 1.4, outputMultiplier: 1.3 },
    { from: 4, cost: 2500, priceMultiplier: 1.5, outputMultiplier: 1.35 },
] as const;

export const MAX_LEVEL = 5;

export function findUpgrade(level: number): UpgradeConfig | undefined {
    return UPGRADES.find((u) => u.from === level);
}
