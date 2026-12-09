/** 每日挑战修饰与稳定轮换。 */

import type { DailyMod } from './types';

export const DAILY_MODS: readonly DailyMod[] = [
    { id: 'rich', name: '尸潮淘金日', icon: '💰', desc: '金币 ×2，经验正常',
      goldMul: 2, expMul: 1, spawnMul: 1, shopDisabled: false },
    { id: 'frenzy', name: '狂乱周五', icon: '🔥', desc: '刷怪加速 ×1.3，金币 ×1.5',
      goldMul: 1.5, expMul: 1, spawnMul: 0.77, shopDisabled: false },
    { id: 'study', name: '科研之夜', icon: '⚗', desc: '经验 ×2，金币减半',
      goldMul: 0.5, expMul: 2, spawnMul: 1, shopDisabled: false },
    { id: 'hardline', name: '铁血纪律', icon: '🚫', desc: '波间商店禁用，经验 ×1.5',
      goldMul: 1, expMul: 1.5, spawnMul: 1, shopDisabled: true },
    { id: 'horde', name: '暴走尸潮', icon: '💀', desc: '刷怪加速 ×1.5，经验 ×1.5',
      goldMul: 1, expMul: 1.5, spawnMul: 0.67, shopDisabled: false },
] as const;

/** 按日期稳定选一个修饰（本地时区） */
export function dailyModFor(date = new Date()): DailyMod {
    const seed = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
    return DAILY_MODS[seed % DAILY_MODS.length]!;
}

/** 本周轮换顺序（预览用：今天 + 后两天） */
export function dailyModPreview(date = new Date(), count = 3): readonly { mod: DailyMod; when: string }[] {
    const out: { mod: DailyMod; when: string }[] = [];
    for (let i = 0; i < count; i += 1) {
        const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + i);
        out.push({
            mod: dailyModFor(d),
            when: i === 0 ? '今天' : i === 1 ? '明天' : `${d.getMonth() + 1}/${d.getDate()}`,
        });
    }
    return out;
}
