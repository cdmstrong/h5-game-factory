/** 配置自检：写错在启动时暴露。 */

import { PRODUCTS } from './products';
import { MAX_LEVEL, UPGRADES } from './upgrades';

export function validateConfig(): string[] {
    const errors: string[] = [];
    const ids = new Set<string>();
    for (const p of PRODUCTS) {
        if (ids.has(p.id)) errors.push(`商品 id 重复：${p.id}`);
        ids.add(p.id);
        if (p.price <= p.cost) errors.push(`${p.name} 售价不高于成本，会亏本`);
        if (p.produceAmount <= 0) errors.push(`${p.name} 产量必须为正`);
    }
    const levels = UPGRADES.map((u) => u.from);
    for (let level = 1; level < MAX_LEVEL; level += 1) {
        if (!levels.includes(level)) errors.push(`缺少 ${level} 级的升级配置`);
    }
    return errors;
}
