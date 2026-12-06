import { describe, expect, it } from 'vitest';
import { ShopState } from '../../src/game/domain/shop-state';
import {
    BALANCE,
    GOODS,
    MAX_LEVEL,
    SLOT_COUNT,
    findGoods,
    findUpgrade,
    goodsBySlot,
    validateConfig,
} from '../../src/game/data/game-data';

describe('配置表', () => {
    it('自身一致', () => {
        expect(validateConfig()).toEqual([]);
    });

    it('每个展台都有商品，且槽号连续', () => {
        for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
            expect(goodsBySlot(slot)).toBeDefined();
        }
    });
});

describe('ShopState · 初始', () => {
    it('初始金币与声望', () => {
        const state = new ShopState();
        expect(state.coins).toBe(BALANCE.startCoins);
        expect(state.rep).toBe(BALANCE.startRep);
        expect(state.level).toBe(1);
    });

    it('只有 unlockRep 为 0 的商品是解锁的', () => {
        const state = new ShopState();
        for (const goods of GOODS) {
            expect(state.isUnlocked(goods)).toBe(goods.unlockRep === 0);
        }
    });
});

describe('ShopState · 进货', () => {
    it('买得起就买，扣钱加库存', () => {
        const state = new ShopState();
        const bread = findGoods('bread')!;
        const result = state.doBuy('bread', 5);
        expect(result.ok).toBe(true);
        expect(state.stockOf('bread')).toBe(5);
        expect(state.coins).toBe(BALANCE.startCoins - 5 * bread.cost);
    });

    it('钱不够时按能买的量买', () => {
        const state = new ShopState();
        state.coins = 12; // 面包 5 金币/个 → 2 个
        const result = state.doBuy('bread', 10);
        expect(result.ok).toBe(true);
        expect(state.stockOf('bread')).toBe(2);
        expect(state.coins).toBe(2);
    });

    it('完全买不起时失败', () => {
        const state = new ShopState();
        state.coins = 1;
        expect(state.doBuy('bread', 1).code).toBe('NO_COINS');
    });

    it('库存上限生效', () => {
        const state = new ShopState();
        state.coins = 1e6;
        const cap = findGoods('bread')!.stockCap;
        state.doBuy('bread', 9999);
        expect(state.stockOf('bread')).toBe(cap);
        expect(state.doBuy('bread', 1).code).toBe('STOCK_FULL');
    });

    it('未解锁商品不能买', () => {
        const state = new ShopState();
        state.coins = 1e6;
        expect(state.doBuy('wine', 1).code).toBe('LOCKED');
    });

    it('未知商品失败', () => {
        const state = new ShopState();
        expect(state.doBuy('nope', 1).code).toBe('NO_GOODS');
    });
});

describe('ShopState · tick 与客流', () => {
    it('没库存时不产生销售', () => {
        const state = new ShopState();
        const result = state.tick(60);
        expect(result.events.filter((e) => e.type === 'sold')).toHaveLength(0);
        expect(state.soldTotal).toBe(0);
    });

    it('有库存时随时间卖出', () => {
        const state = new ShopState();
        state.coins = 1000;
        state.doBuy('bread', 30);
        const before = state.coins;

        state.tick(60); // 60 秒 × 0.35 客流 ≈ 21 个顾客
        expect(state.soldTotal).toBeGreaterThan(0);
        expect(state.coins).toBeGreaterThan(before);
        expect(state.rep).toBeGreaterThan(0);
    });

    it('优先卖第一个有货的商品', () => {
        const state = new ShopState();
        state.coins = 1e6;
        state.doBuy('bread', 50);
        state.doBuy('milk', 50); // 声望不到，买不进

        state.tick(30);
        expect(state.soldTotal).toBeGreaterThan(0);
        // 牛奶被锁，只有面包能卖
        expect(state.stockOf('milk')).toBe(0);
    });

    it('售出后 lastSoldSlot 指向对应展台', () => {
        const state = new ShopState();
        state.coins = 1000;
        state.doBuy('bread', 20);
        state.tick(30);
        expect(state.lastSoldSlot).toBe(findGoods('bread')!.slot);
    });

    it('steps <= 0 是空操作', () => {
        const state = new ShopState();
        expect(state.tick(0).events).toHaveLength(0);
        expect(state.tick(-5).events).toHaveLength(0);
    });
});

describe('ShopState · 升级', () => {
    it('扣钱、升级、提高客流', () => {
        const state = new ShopState();
        state.coins = 1000;
        const before = state.trafficPerSecond;
        const upgrade = findUpgrade(1)!;

        expect(state.doUpgrade().ok).toBe(true);
        expect(state.level).toBe(2);
        expect(state.trafficPerSecond).toBeCloseTo(before * upgrade.trafficMultiplier);
    });

    it('钱不够时失败', () => {
        const state = new ShopState();
        state.coins = 1;
        expect(state.doUpgrade().code).toBe('NO_COINS');
        expect(state.level).toBe(1);
    });

    it('满级后失败', () => {
        const state = new ShopState();
        state.coins = 1e9;
        for (let level = 1; level < MAX_LEVEL; level += 1) {
            expect(state.doUpgrade().ok).toBe(true);
        }
        expect(state.doUpgrade().code).toBe('MAX_LEVEL');
    });

    it('声誉累积能解锁新商品', () => {
        const state = new ShopState();
        state.coins = 1e6;
        state.doBuy('bread', 60);

        const milk = findGoods('milk')!;
        expect(state.isUnlocked(milk)).toBe(false);

        // 一直卖到声望够
        for (let i = 0; i < 200 && !state.isUnlocked(milk); i += 1) {
            if (state.stockOf('bread') < 10) state.doBuy('bread', 40);
            state.tick(30);
        }
        expect(state.isUnlocked(milk)).toBe(true);
    });
});

describe('ShopState · 快照', () => {
    it('快照包含全部商品与展台信息', () => {
        const state = new ShopState();
        const snapshot = state.toSnapshot();
        expect(snapshot.goods).toHaveLength(GOODS.length);
        expect(snapshot.goods.map((g) => g.slot).sort((a, b) => a - b)).toEqual(
            Array.from({ length: SLOT_COUNT }, (_, i) => i),
        );
        expect(snapshot.trafficPerSecond).toBeCloseTo(BALANCE.baseTraffic);
    });

    it('满级时快照没有 nextUpgrade', () => {
        const state = new ShopState();
        state.level = MAX_LEVEL;
        expect(state.toSnapshot().nextUpgrade).toBeUndefined();
    });
});

describe('ShopState · 存档', () => {
    it('toDict / fromDict 往返', () => {
        const state = new ShopState();
        state.coins = 4321;
        state.rep = 77;
        state.level = 3;
        state.soldTotal = 120;
        state.revenue = 9999;
        state.stock.bread = 12;

        const restored = ShopState.fromDict(state.toDict());
        expect(restored.coins).toBe(4321);
        expect(restored.rep).toBe(77);
        expect(restored.level).toBe(3);
        expect(restored.soldTotal).toBe(120);
        expect(restored.revenue).toBe(9999);
        expect(restored.stockOf('bread')).toBe(12);
    });

    it('缺字段用默认值', () => {
        const restored = ShopState.fromDict({});
        expect(restored.coins).toBe(BALANCE.startCoins);
        expect(restored.level).toBe(1);
    });

    it('非法字段被钳制', () => {
        const restored = ShopState.fromDict({
            coins: Number.NaN,
            level: 99,
            rep: -50,
            stock: { bread: 1e9 },
        });
        expect(restored.coins).toBe(BALANCE.startCoins);
        expect(restored.level).toBe(MAX_LEVEL);
        expect(restored.rep).toBe(0);
        expect(restored.stockOf('bread')).toBe(findGoods('bread')!.stockCap);
    });

    it('序列化不含时间戳', () => {
        expect(Object.keys(new ShopState().toDict()).sort()).toEqual([
            'coins',
            'level',
            'rep',
            'revenue',
            'soldTotal',
            'stock',
        ]);
    });
});

describe('ShopState · 命令', () => {
    it('未知命令被拒绝', () => {
        expect(new ShopState().execute({ type: 'nope' }).code).toBe('UNKNOWN_COMMAND');
    });

    it('buy 命令透传', () => {
        const state = new ShopState();
        state.coins = 1000;
        expect(state.execute({ type: 'buy', payload: { id: 'bread', amount: 3 } }).ok).toBe(true);
        expect(state.stockOf('bread')).toBe(3);
    });

    it('upgrade 命令透传', () => {
        const state = new ShopState();
        state.coins = 1000;
        expect(state.execute({ type: 'upgrade' }).ok).toBe(true);
        expect(state.level).toBe(2);
    });
});
