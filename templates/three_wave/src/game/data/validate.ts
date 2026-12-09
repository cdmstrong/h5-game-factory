/** 数据完整性校验。 */

import { ACHIEVEMENTS } from './achievements';
import { BALANCE } from './balance-core';
import { ENEMY_TYPES, bossHpFor } from './enemies';
import { LEVELS } from './levels';
import { UPGRADES } from './weapons';
import { WAVES } from './waves';
import { WAVE_EVENTS } from './events';
import { DAILY_MODS } from './daily';

export function validateConfig(): string[] {
    const errors: string[] = [];
    const keys = new Set<string>();
    for (const upgrade of UPGRADES) {
        if (keys.has(upgrade.key)) errors.push(`升级 key 重复：${upgrade.key}`);
        keys.add(upgrade.key);
        if (upgrade.max <= 0) errors.push(`${upgrade.name} max 非法`);
    }
    const ids = new Set<string>();
    for (const enemy of ENEMY_TYPES) {
        if (ids.has(enemy.id)) errors.push(`怪物 id 重复：${enemy.id}`);
        ids.add(enemy.id);
        if (enemy.weight <= 0) errors.push(`${enemy.name} 权重非法`);
    }
    if (ENEMY_TYPES.length !== 9) errors.push(`小怪必须正好 9 种，当前 ${ENEMY_TYPES.length}`);
    for (const wave of WAVES) {
        if (wave.boss && wave.wave % BALANCE.bossEvery !== 0) errors.push(`第 ${wave.wave} 波 BOSS 标记与周期不符`);
        if (!wave.boss && wave.wave % BALANCE.bossEvery === 0) errors.push(`第 ${wave.wave} 波缺少 BOSS`);
    }
    if (BALANCE.bossKnockbackResist < 0 || BALANCE.bossKnockbackResist >= 1) errors.push('BOSS 击退抗性须在 [0,1)');
    if (BALANCE.bossEnrageAt <= 0 || BALANCE.bossEnrageAt >= 1) errors.push('BOSS 狂暴阈值须在 (0,1)');
    if (BALANCE.bossSpitInterval <= 0) errors.push('BOSS 吐酸间隔必须为正');
    if (BALANCE.bossSpitDamage <= 0) errors.push('BOSS 酸弹伤害必须为正');
    if (bossHpFor(5, 1) <= 0) errors.push('BOSS 血量曲线异常');

    const idLists: readonly (readonly { id: string | number }[])[] = [WAVE_EVENTS, DAILY_MODS, ACHIEVEMENTS, LEVELS];
    for (const list of idLists) {
        const seen = new Set<string | number>();
        for (const item of list) {
            if (seen.has(item.id)) errors.push(`id 重复：${item.id}`);
            seen.add(item.id);
        }
    }
    return errors;
}
