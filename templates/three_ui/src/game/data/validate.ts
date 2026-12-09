/** 配置自检：写错在启动时暴露。 */

import { GOODS, SLOT_COUNT } from './goods';
import { UPGRADES } from './upgrades';

export function validateConfig(): string[] {
    const errors: string[] = [];
    const ids = new Set<string>();
    const slots = new Set<number>();

    for (const goods of GOODS) {
        if (ids.has(goods.id)) errors.push(`商品 id 重复：${goods.id}`);
        ids.add(goods.id);
        if (slots.has(goods.slot)) errors.push(`展台号重复：${goods.slot}`);
        slots.add(goods.slot);
        if (goods.price <= goods.cost) errors.push(`${goods.name} 售价不高于成本`);
        if (goods.slot < 0 || goods.slot >= SLOT_COUNT) errors.push(`${goods.name} 展台号越界`);
    }

    for (const level of [1, 2]) {
        if (!UPGRADES.some((u) => u.from === level)) errors.push(`缺少 ${level} 级升级配置`);
    }
    return errors;
}
