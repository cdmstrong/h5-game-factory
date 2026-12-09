/** 配置自检：互斥关系与等级门槛。 */

import { EVENTS } from './events';
import { CITY_LEVELS } from './levels';
import { POLICIES, findPolicy } from './policies';

export function validateConfig(): string[] {
    const errors: string[] = [];
    const ids = new Set(POLICIES.map((p) => p.id));

    for (const policy of POLICIES) {
        for (const other of policy.conflictsWith ?? []) {
            if (!ids.has(other)) errors.push(`${policy.name} 互斥了不存在的政策：${other}`);
            const otherPolicy = findPolicy(other);
            if (otherPolicy && !(otherPolicy.conflictsWith ?? []).includes(policy.id)) {
                errors.push(`互斥关系不对称：${policy.id} ↔ ${other}`);
            }
        }
    }

    for (const event of EVENTS) {
        if (event.when.minLevel !== undefined && event.when.minLevel >= CITY_LEVELS.length) {
            errors.push(`事件 ${event.id} 的等级门槛越界`);
        }
    }
    return errors;
}
