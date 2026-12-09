/** 武器模式与基础战斗配置。 */

import type { WeaponMode, WeaponStats, UpgradeConfig } from './types';

/** 武器模式：机枪=平行弹幕高射速；霰弹=扇形5发近距高伤 */
export const WEAPON_MODES: Record<WeaponMode, { name: string; icon: string; pellets: number; spread: number; dmgMul: number; rateMul: number; speedMul: number; desc: string }> = {
    machinegun: { name: '机枪', icon: '🔫', pellets: 0, spread: 0, dmgMul: 1, rateMul: 1, speedMul: 1,
        desc: '平行弹幕 · 高射速 · 远程稳定' },
    shotgun: { name: '霰弹枪', icon: '💥', pellets: 5, spread: 0.14, dmgMul: 1.5, rateMul: 0.45, speedMul: 0.7,
        desc: '扇形 5 发 · 近距高伤 · 射速慢' },
};

export const WEAPON_BASE: WeaponStats = {
    damage: 1,
    rate: 0.125,
    barrels: 2,
    spread: 0.07,
    pierce: 0,
    speed: 55,
    crit: 0,
    shrapnel: 0,
    magnet: 0,
    knockback: 0,
};

export const UPGRADES: readonly UpgradeConfig[] = [
    { key: 'rate', icon: '⚡', name: '高速枪机', max: 5, desc: '射速 +25%，倾泻更多子弹' },
    { key: 'damage', icon: '💥', name: '穿甲弹', max: 5, desc: '每发伤害 +1，两枪变一枪' },
    { key: 'barrels', icon: '🔱', name: '多管齐射', max: 4, desc: '每次开火 +1 条弹道，弹幕更宽' },
    { key: 'pierce', icon: '🎯', name: '贯穿弹头', max: 3, desc: '子弹可多穿透 1 个僵尸' },
    { key: 'crit', icon: '✨', name: '幸运弹', max: 4, desc: '暴击率 +12%，暴击造成双倍伤害' },
    { key: 'speed', icon: '🚀', name: '高压膛线', max: 3, desc: '弹速 +30%，更快命中远处目标' },
    { key: 'shrapnel', icon: '🔪', name: '弹片风暴', max: 3, desc: '击杀爆出致命弹片，溅射周围僵尸' },
    { key: 'magnet', icon: '🧲', name: '磁力弹道', max: 3, desc: '子弹轻微追踪最近的目标' },
    { key: 'knockback', icon: '🥊', name: '震荡弹头', max: 3,
      desc: '命中把僵尸轰退（每 0.5 秒最多一次），拉开安全距离' },
] as const;
