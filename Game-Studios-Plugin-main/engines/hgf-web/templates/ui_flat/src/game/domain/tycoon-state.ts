/**
 * 玩法规则：**唯一允许改状态的地方**。
 *
 * 纯 TS，不 import Phaser / React / DOM。
 * 页面里出现 `coins -= x` 一律打回——那是这里的活。
 */

import { FAIL, OK, type ActionResult } from '../../framework/hgf/core/result';
import type { DomainEvent, GameCommand, GameStateLike, TickResult } from '../../framework/hgf/app/game-state';
import { BALANCE, MAX_LEVEL, PRODUCTS, findProduct, findUpgrade, type ProductConfig } from '../data/game-data';

export const GAME_STATE_VERSION = 1;

export type StockDict = Record<string, number>;

export type GameSnapshot = {
    coins: number;
    level: number;
    day: number;
    revenue: number;
    stock: StockDict;
    sold: StockDict;
    products: readonly ProductConfig[];
    nextUpgrade?: { cost: number };
    secondsPerDay: number;
};

export class TycoonState implements GameStateLike {
    readonly VERSION = GAME_STATE_VERSION;

    coins: number = BALANCE.startCoins;
    level = 1;
    stock: StockDict = {};
    sold: StockDict = {};
    revenue = 0;
    day = 1;
    /** 一步内累积的天数进度（秒） */
    private secondsToday = 0;


    constructor() {
        for (const product of PRODUCTS) {
            this.stock[product.id] = 0;
            this.sold[product.id] = 0;
        }
    }

    // —— 只读查询：页面可以直接看，但不能写

    get priceMultiplier(): number {
        let multiplier = 1;
        for (const upgrade of this.upgradePath()) multiplier *= upgrade.priceMultiplier;
        return multiplier;
    }

    get outputMultiplier(): number {
        let multiplier = 1;
        for (const upgrade of this.upgradePath()) multiplier *= upgrade.outputMultiplier;
        return multiplier;
    }

    isUnlocked(product: ProductConfig): boolean {
        return this.level >= product.unlockLevel;
    }

    priceOf(productId: string): number {
        const product = findProduct(productId);
        if (!product) return 0;
        return Math.round(product.price * this.priceMultiplier);
    }

    stockOf(productId: string): number {
        return this.stock[productId] ?? 0;
    }

    toSnapshot(): GameSnapshot {
        const next = findUpgrade(this.level);
        return {
            coins: this.coins,
            level: this.level,
            day: this.day,
            revenue: this.revenue,
            stock: { ...this.stock },
            sold: { ...this.sold },
            products: PRODUCTS,
            ...(next ? { nextUpgrade: { cost: next.cost } } : {}),
            secondsPerDay: BALANCE.secondsPerDay,
        };
    }

    // —— 主循环

    /**
     * 推进 `steps` 步（默认 1 步 = 1 秒）。
     *
     * 规则：
     *   - 每秒自动卖出至多 autoSellPerStep 份（优先卖已解锁且库存最多的）
     *   - 累计满一天扣一次房租，天数 +1
     */
    tick(steps: number): TickResult {
        const events: DomainEvent[] = [];
        if (steps <= 0) return { events };

        for (let i = 0; i < steps; i += 1) {
            const sold = this.autoSellStep();
            if (sold.amount > 0) {
                events.push({ type: 'sold', amount: sold.amount, revenue: sold.revenue });
            }

            this.secondsToday += 1;
            if (this.secondsToday >= BALANCE.secondsPerDay) {
                this.secondsToday = 0;
                this.day += 1;
                this.coins = Math.max(0, this.coins - BALANCE.dailyRent);
                events.push({ type: 'message', text: `第 ${this.day} 天，支付房租 ${BALANCE.dailyRent}` });
            }
        }

        return { events };
    }

    private autoSellStep(): { amount: number; revenue: number } {
        let remaining = BALANCE.autoSellPerStep;
        let amount = 0;
        let revenue = 0;

        for (const product of PRODUCTS) {
            if (remaining <= 0) break;
            if (!this.isUnlocked(product)) continue;
            const stock = this.stockOf(product.id);
            if (stock <= 0) continue;

            const sell = Math.min(stock, remaining);
            this.stock[product.id] = stock - sell;
            this.sold[product.id] = (this.sold[product.id] ?? 0) + sell;
            const income = sell * this.priceOf(product.id);
            this.coins += income;
            this.revenue += income;
            remaining -= sell;
            amount += sell;
            revenue += income;
        }

        return { amount, revenue };
    }

    // —— 玩家动作：全部走 execute，页面不直接调

    execute(command: GameCommand): ActionResult & { events?: readonly DomainEvent[] } {
        switch (command.type) {
            case 'buy':
                return this.doBuy(String(command.payload?.id ?? ''), Number(command.payload?.amount ?? 1));
            case 'produce':
                return this.doProduce(String(command.payload?.id ?? ''), Number(command.payload?.amount ?? 1));
            case 'sellAll':
                return this.doSellAll(String(command.payload?.id ?? ''));
            case 'upgrade':
                return this.doUpgrade();
            default:
                return FAIL(`未知操作：${command.type}`, 'UNKNOWN_COMMAND');
        }
    }

    doBuy(productId: string, amount = 1): ActionResult {
        const product = findProduct(productId);
        if (!product) return FAIL('商品不存在', 'NO_PRODUCT');
        if (!this.isUnlocked(product)) return FAIL(`${product.name} 还没解锁`, 'LOCKED');

        const count = Math.max(1, Math.floor(amount));
        const room = product.stockCap - this.stockOf(productId);
        if (room <= 0) return FAIL(`${product.name} 库存已满`, 'STOCK_FULL');

        const affordable = Math.floor(this.coins / product.cost);
        const actual = Math.min(count, room, affordable);
        if (actual <= 0) return FAIL('金币不足', 'NO_COINS');

        this.coins -= actual * product.cost;
        this.stock[productId] = this.stockOf(productId) + actual;
        return OK(`购入 ${product.name} ${actual} 份`);
    }

    doProduce(productId: string, amount = 1): ActionResult {
        const product = findProduct(productId);
        if (!product) return FAIL('商品不存在', 'NO_PRODUCT');
        if (!this.isUnlocked(product)) return FAIL(`${product.name} 还没解锁`, 'LOCKED');

        const count = Math.max(1, Math.floor(amount));
        const enough = Math.floor(this.stockOf(productId) / product.produceCost);
        const actual = Math.min(count, enough);
        if (actual <= 0) return FAIL(`${product.name} 库存不足，无法生产`, 'NO_MATERIAL');

        this.stock[productId] = this.stockOf(productId) - actual * product.produceCost;
        const output = Math.round(actual * product.produceAmount * this.outputMultiplier);
        const gain = output * this.priceOf(productId);
        // 生产即售出：加工后立刻变现，不占库存
        this.sold[productId] = (this.sold[productId] ?? 0) + output;
        this.coins += gain;
        this.revenue += gain;
        return OK(`生产 ${product.name} ${output} 份，售出 ${gain} 金币`);
    }

    doSellAll(productId: string): ActionResult {
        const product = findProduct(productId);
        if (!product) return FAIL('商品不存在', 'NO_PRODUCT');

        const stock = this.stockOf(productId);
        if (stock <= 0) return FAIL(`${product.name} 没有库存`, 'NO_STOCK');

        const income = stock * this.priceOf(productId);
        this.stock[productId] = 0;
        this.sold[productId] = (this.sold[productId] ?? 0) + stock;
        this.coins += income;
        this.revenue += income;
        return OK(`售出 ${product.name} ${stock} 份，获得 ${income} 金币`);
    }

    doUpgrade(): ActionResult {
        if (this.level >= MAX_LEVEL) return FAIL('已经是最高等级', 'MAX_LEVEL');
        const upgrade = findUpgrade(this.level);
        if (!upgrade) return FAIL('没有可用的升级配置', 'NO_UPGRADE');
        if (this.coins < upgrade.cost) return FAIL(`升级需要 ${upgrade.cost} 金币`, 'NO_COINS');

        this.coins -= upgrade.cost;
        this.level += 1;
        return OK(`升到 ${this.level} 级`);
    }

    private upgradePath(): readonly { priceMultiplier: number; outputMultiplier: number }[] {
        const path: { priceMultiplier: number; outputMultiplier: number }[] = [];
        for (let level = 1; level < this.level; level += 1) {
            const upgrade = findUpgrade(level);
            if (upgrade) path.push(upgrade);
        }
        return path;
    }

    // —— 存档

    /**
     * 序列化为存档字典。
     *
     * **不在这里读系统时间**：时间戳由 app 层的 SaveService 统一写入，
     * domain 保持纯函数语义，否则单测结果会随运行时刻变化。
     */
    toDict(): Record<string, unknown> {
        return {
            coins: this.coins,
            level: this.level,
            stock: { ...this.stock },
            sold: { ...this.sold },
            revenue: this.revenue,
            day: this.day,
        };
    }

    /**
     * 加字段不用迁移：给默认值即可。
     * 改字段名 / 改语义才需要写 `migrations` 并升 VERSION。
     */
    static fromDict(data: Record<string, unknown>): TycoonState {
        const state = new TycoonState();
        state.coins = numberOr(data.coins, BALANCE.startCoins);
        state.level = Math.min(MAX_LEVEL, Math.max(1, numberOr(data.level, 1)));
        state.revenue = numberOr(data.revenue, 0);
        state.day = Math.max(1, numberOr(data.day, 1));

        const stock = data.stock;
        if (stock && typeof stock === 'object' && !Array.isArray(stock)) {
            for (const product of PRODUCTS) {
                const raw = (stock as Record<string, unknown>)[product.id];
                state.stock[product.id] = clamp(numberOr(raw, 0), 0, product.stockCap);
            }
        }
        const sold = data.sold;
        if (sold && typeof sold === 'object' && !Array.isArray(sold)) {
            for (const product of PRODUCTS) {
                state.sold[product.id] = Math.max(0, numberOr((sold as Record<string, unknown>)[product.id], 0));
            }
        }
        return state;
    }
}

function numberOr(raw: unknown, fallback: number): number {
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}
