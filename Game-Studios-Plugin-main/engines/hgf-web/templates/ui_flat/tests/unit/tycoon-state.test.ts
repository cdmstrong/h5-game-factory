import { describe, expect, it } from 'vitest';
import { TycoonState } from '../../src/game/domain/tycoon-state';
import { BALANCE, MAX_LEVEL, PRODUCTS, findProduct, findUpgrade, validateConfig } from '../../src/game/data/game-data';

function freshState(): TycoonState {
    return new TycoonState();
}

describe('配置表', () => {
    it('自身一致（无重复 id、售价高于成本、升级链完整）', () => {
        expect(validateConfig()).toEqual([]);
    });
});

describe('TycoonState · 初始', () => {
    it('按配置给初始金币和库存', () => {
        const state = freshState();
        expect(state.coins).toBe(BALANCE.startCoins);
        expect(state.level).toBe(1);
        expect(state.day).toBe(1);
        for (const product of PRODUCTS) expect(state.stockOf(product.id)).toBe(0);
    });

    it('1 级只解锁第一个商品', () => {
        const state = freshState();
        expect(state.isUnlocked(PRODUCTS[0])).toBe(true);
        expect(state.isUnlocked(PRODUCTS[1])).toBe(false);
    });
});

describe('TycoonState · 买入', () => {
    it('够钱就买，扣金币、加库存', () => {
        const state = freshState();
        const apple = findProduct('apple')!;
        const result = state.doBuy('apple', 5);
        expect(result.ok).toBe(true);
        expect(state.stockOf('apple')).toBe(5);
        expect(state.coins).toBe(BALANCE.startCoins - 5 * apple.cost);
    });

    it('钱不够时按能买的量买，不整单失败', () => {
        const state = freshState();
        state.coins = 10; // 只够买 2 个苹果（4 金币/个）
        const result = state.doBuy('apple', 10);
        expect(result.ok).toBe(true);
        expect(state.stockOf('apple')).toBe(2);
        expect(state.coins).toBe(2);
    });

    it('完全买不起时失败', () => {
        const state = freshState();
        state.coins = 1;
        const result = state.doBuy('apple', 1);
        expect(result.ok).toBe(false);
        expect(result.code).toBe('NO_COINS');
    });

    it('库存上限生效', () => {
        const state = freshState();
        state.coins = 1e6;
        const cap = findProduct('apple')!.stockCap;
        state.doBuy('apple', 10000);
        expect(state.stockOf('apple')).toBe(cap);

        const again = state.doBuy('apple', 1);
        expect(again.code).toBe('STOCK_FULL');
    });

    it('未解锁商品不能买', () => {
        const state = freshState();
        state.coins = 1e6;
        const result = state.doBuy('tea', 1);
        expect(result.code).toBe('LOCKED');
    });
});

describe('TycoonState · 生产', () => {
    it('消耗库存并产出收入', () => {
        const state = freshState();
        state.coins = 1000;
        state.doBuy('apple', 10);
        const before = state.coins;

        const result = state.doProduce('apple', 3);
        expect(result.ok).toBe(true);
        // 每个苹果消耗 1 份原料，产出 1 份（1 级 multiplier 为 1）
        expect(state.stockOf('apple')).toBe(7);
        expect(state.coins).toBeGreaterThan(before);
    });

    it('原料不足时失败', () => {
        const state = freshState();
        const result = state.doProduce('apple', 1);
        expect(result.code).toBe('NO_MATERIAL');
    });

    it('原料少于请求数量时按能做的量生产', () => {
        const state = freshState();
        state.coins = 1000;
        state.doBuy('apple', 2);
        const result = state.doProduce('apple', 10);
        expect(result.ok).toBe(true);
        expect(state.stockOf('apple')).toBe(0);
    });
});

describe('TycoonState · 卖出', () => {
    it('清空库存并结算', () => {
        const state = freshState();
        state.coins = 1000;
        state.doBuy('apple', 8);
        const result = state.doSellAll('apple');
        expect(result.ok).toBe(true);
        expect(state.stockOf('apple')).toBe(0);
        expect(result.msg).toContain('8');
    });

    it('没库存时失败', () => {
        const state = freshState();
        expect(state.doSellAll('apple').code).toBe('NO_STOCK');
    });
});

describe('TycoonState · 升级', () => {
    it('扣钱、升级、提高倍率', () => {
        const state = freshState();
        state.coins = 10_000;
        const upgrade = findUpgrade(1)!;
        const result = state.doUpgrade();

        expect(result.ok).toBe(true);
        expect(state.level).toBe(2);
        expect(state.priceMultiplier).toBeCloseTo(upgrade.priceMultiplier);
        expect(state.outputMultiplier).toBeCloseTo(upgrade.outputMultiplier);
    });

    it('钱不够时失败且不改等级', () => {
        const state = freshState();
        state.coins = 1;
        expect(state.doUpgrade().code).toBe('NO_COINS');
        expect(state.level).toBe(1);
    });

    it('满级后失败', () => {
        const state = freshState();
        state.coins = 1e9;
        for (let i = 1; i < MAX_LEVEL; i += 1) expect(state.doUpgrade().ok).toBe(true);
        expect(state.level).toBe(MAX_LEVEL);
        expect(state.doUpgrade().code).toBe('MAX_LEVEL');
    });

    it('升级后售价跟着涨', () => {
        const state = freshState();
        state.coins = 10_000;
        const before = state.priceOf('apple');
        state.doUpgrade();
        expect(state.priceOf('apple')).toBeGreaterThan(before);
    });
});

describe('TycoonState · tick', () => {
    it('自动卖出已解锁且有库存的商品', () => {
        const state = freshState();
        state.coins = 1000;
        state.doBuy('apple', 10);
        const before = state.coins;

        const result = state.tick(1);
        expect(state.stockOf('apple')).toBe(10 - BALANCE.autoSellPerStep);
        expect(state.coins).toBeGreaterThan(before);
        expect(result.events.some((e) => e.type === 'sold')).toBe(true);
    });

    it('没库存时不产生 sold 事件', () => {
        const state = freshState();
        const result = state.tick(3);
        expect(result.events.some((e) => e.type === 'sold')).toBe(false);
    });

    it('满一天扣房租、天数 +1', () => {
        const state = freshState();
        state.coins = 1000;
        const result = state.tick(BALANCE.secondsPerDay);
        expect(state.day).toBe(2);
        expect(result.events.some((e) => e.type === 'message')).toBe(true);
    });

    it('房租不会把金币扣成负数', () => {
        const state = freshState();
        state.coins = 1;
        state.tick(BALANCE.secondsPerDay);
        expect(state.coins).toBe(0);
    });

    it('steps <= 0 是空操作', () => {
        const state = freshState();
        const before = state.coins;
        expect(state.tick(0).events).toHaveLength(0);
        expect(state.coins).toBe(before);
    });
});

describe('TycoonState · 存档', () => {
    it('toDict / fromDict 往返', () => {
        const state = freshState();
        state.coins = 777;
        state.level = 3;
        state.day = 9;
        state.revenue = 4321;
        state.stock.apple = 12;
        state.sold.tea = 5;

        const restored = TycoonState.fromDict(state.toDict());
        expect(restored.coins).toBe(777);
        expect(restored.level).toBe(3);
        expect(restored.day).toBe(9);
        expect(restored.revenue).toBe(4321);
        expect(restored.stockOf('apple')).toBe(12);
    });

    it('缺字段时用默认值（加字段不需要迁移）', () => {
        const restored = TycoonState.fromDict({});
        expect(restored.coins).toBe(BALANCE.startCoins);
        expect(restored.level).toBe(1);
        expect(restored.day).toBe(1);
    });

    it('非法字段被钳制到合法范围', () => {
        const restored = TycoonState.fromDict({
            level: 999,
            day: -5,
            stock: { apple: 1e9 },
            coins: Number.NaN,
        });
        expect(restored.level).toBe(MAX_LEVEL);
        expect(restored.day).toBe(1);
        expect(restored.stockOf('apple')).toBe(findProduct('apple')!.stockCap);
        expect(restored.coins).toBe(BALANCE.startCoins);
    });

    it('序列化结果不含时间戳（domain 保持纯函数）', () => {
        const dict = freshState().toDict();
        expect(Object.keys(dict).sort()).toEqual(['coins', 'day', 'level', 'revenue', 'sold', 'stock']);
    });
});

describe('TycoonState · 命令分发', () => {
    it('未知命令被拒绝', () => {
        const state = freshState();
        expect(state.execute({ type: 'nope' }).code).toBe('UNKNOWN_COMMAND');
    });

    it('命令透传到对应动作', () => {
        const state = freshState();
        state.coins = 1000;
        expect(state.execute({ type: 'buy', payload: { id: 'apple', amount: 3 } }).ok).toBe(true);
        expect(state.stockOf('apple')).toBe(3);
    });
});
