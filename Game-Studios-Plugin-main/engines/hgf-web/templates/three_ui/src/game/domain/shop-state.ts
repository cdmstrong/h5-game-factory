/**
 * 玩法规则：**唯一允许改状态的地方**。
 *
 * 纯 TS，不 import three / react / DOM。
 */

import { FAIL, OK, type ActionResult } from '../../framework/hgf/core/result';
import type { DomainEvent, GameCommand, GameStateLike, TickResult } from '../../framework/hgf/app/game-state';
import { BALANCE, GOODS, MAX_LEVEL, findGoods, findUpgrade, type GoodsConfig } from '../data/game-data';

export const GAME_STATE_VERSION = 1;

export type StockDict = Record<string, number>;

export type GoodsView = {
    id: string;
    name: string;
    slot: number;
    color: number;
    cost: number;
    price: number;
    stock: number;
    stockCap: number;
    unlocked: boolean;
    unlockRep: number;
};

export type GameSnapshot = {
    coins: number;
    rep: number;
    level: number;
    trafficPerSecond: number;
    /** 累计售出件数 */
    soldTotal: number;
    /** 累计营收 */
    revenue: number;
    goods: readonly GoodsView[];
    nextUpgrade?: { cost: number; trafficMultiplier: number };
    /** 3D 场景需要高亮的展台（最近售出的） */
    lastSoldSlot: number | null;
};

export class ShopState implements GameStateLike {
    readonly VERSION = GAME_STATE_VERSION;

    coins: number = BALANCE.startCoins;
    rep: number = BALANCE.startRep;
    level = 1;
    soldTotal = 0;
    revenue = 0;
    lastSoldSlot: number | null = null;

    stock: StockDict = {};
    /** 小数客流累积到 1 才产生一个顾客 */
    private trafficCarry = 0;

    constructor() {
        for (const goods of GOODS) this.stock[goods.id] = 0;
    }

    // —— 只读

    get trafficMultiplier(): number {
        let multiplier = 1;
        for (let level = 1; level < this.level; level += 1) {
            const upgrade = findUpgrade(level);
            if (upgrade) multiplier *= upgrade.trafficMultiplier;
        }
        return multiplier;
    }

    get trafficPerSecond(): number {
        return BALANCE.baseTraffic * this.trafficMultiplier;
    }

    isUnlocked(goods: GoodsConfig): boolean {
        return this.rep >= goods.unlockRep;
    }

    stockOf(id: string): number {
        return this.stock[id] ?? 0;
    }

    priceOf(id: string): number {
        return findGoods(id)?.price ?? 0;
    }

    toSnapshot(): GameSnapshot {
        const goods: GoodsView[] = GOODS.map((g) => ({
            id: g.id,
            name: g.name,
            slot: g.slot,
            color: g.color,
            cost: g.cost,
            price: g.price,
            stock: this.stockOf(g.id),
            stockCap: g.stockCap,
            unlocked: this.isUnlocked(g),
            unlockRep: g.unlockRep,
        }));

        const next = findUpgrade(this.level);
        return {
            coins: this.coins,
            rep: this.rep,
            level: this.level,
            trafficPerSecond: this.trafficPerSecond,
            soldTotal: this.soldTotal,
            revenue: this.revenue,
            goods,
            ...(next ? { nextUpgrade: { cost: next.cost, trafficMultiplier: next.trafficMultiplier } } : {}),
            lastSoldSlot: this.lastSoldSlot,
        };
    }

    // —— 主循环

    /**
     * 推进 steps 步（1 步 = 1 秒）。
     *
     * 每分钟一个顾客的话，用小数累积更自然：每步加 trafficPerSecond，
     * 攒够 1 就卖一件。
     */
    tick(steps: number): TickResult {
        const events: DomainEvent[] = [];
        if (steps <= 0) return { events };

        for (let i = 0; i < steps; i += 1) {
            this.trafficCarry += this.trafficPerSecond;

            while (this.trafficCarry >= 1) {
                this.trafficCarry -= 1;
                const sale = this.serveOneCustomer();
                if (sale) {
                    events.push({ type: 'sold', amount: sale.amount, revenue: sale.revenue });
                }
            }
        }

        return { events };
    }

    /** 一个顾客从第一个有货的展台买走 purchaseAmount 件 */
    private serveOneCustomer(): { amount: number; revenue: number } | null {
        for (const goods of GOODS) {
            if (!this.isUnlocked(goods)) continue;
            const stock = this.stockOf(goods.id);
            if (stock <= 0) continue;

            const amount = Math.min(stock, BALANCE.purchaseAmount);
            this.stock[goods.id] = stock - amount;
            const income = amount * goods.price;
            this.coins += income;
            this.revenue += income;
            this.soldTotal += amount;
            this.rep += amount;
            this.lastSoldSlot = goods.slot;
            return { amount, revenue: income };
        }
        return null;
    }

    // —— 玩家动作

    execute(command: GameCommand): ActionResult & { events?: readonly DomainEvent[] } {
        switch (command.type) {
            case 'buy':
                return this.doBuy(String(command.payload?.id ?? ''), Number(command.payload?.amount ?? BALANCE.buyBatch));
            case 'upgrade':
                return this.doUpgrade();
            default:
                return FAIL(`未知操作：${command.type}`, 'UNKNOWN_COMMAND');
        }
    }

    doBuy(id: string, amount: number = BALANCE.buyBatch): ActionResult {
        const goods = findGoods(id);
        if (!goods) return FAIL('商品不存在', 'NO_GOODS');
        if (!this.isUnlocked(goods)) return FAIL(`${goods.name} 还没解锁（声望 ${goods.unlockRep}）`, 'LOCKED');

        const room = goods.stockCap - this.stockOf(id);
        if (room <= 0) return FAIL(`${goods.name} 库存已满`, 'STOCK_FULL');

        const count = Math.max(1, Math.floor(amount));
        const affordable = Math.floor(this.coins / goods.cost);
        const actual = Math.min(count, room, affordable);
        if (actual <= 0) return FAIL('金币不足', 'NO_COINS');

        this.coins -= actual * goods.cost;
        this.stock[id] = this.stockOf(id) + actual;
        return OK(`${goods.name} +${actual}`);
    }

    doUpgrade(): ActionResult {
        if (this.level >= MAX_LEVEL) return FAIL('已经是最高等级', 'MAX_LEVEL');
        const upgrade = findUpgrade(this.level);
        if (!upgrade) return FAIL('缺少升级配置', 'NO_UPGRADE');
        if (this.coins < upgrade.cost) return FAIL(`升级需要 ${upgrade.cost} 金币`, 'NO_COINS');

        this.coins -= upgrade.cost;
        this.level += 1;
        return OK(`店铺升到 ${this.level} 级，客流提升`);
    }

    // —— 存档

    /** 不写时间戳：domain 保持纯函数，时间戳归 SaveService 的信封 */
    toDict(): Record<string, unknown> {
        return {
            coins: this.coins,
            rep: this.rep,
            level: this.level,
            soldTotal: this.soldTotal,
            revenue: this.revenue,
            stock: { ...this.stock },
        };
    }

    static fromDict(data: Record<string, unknown>): ShopState {
        const state = new ShopState();
        state.coins = numberOr(data.coins, BALANCE.startCoins);
        state.rep = Math.max(0, numberOr(data.rep, 0));
        state.level = Math.min(MAX_LEVEL, Math.max(1, numberOr(data.level, 1)));
        state.soldTotal = Math.max(0, numberOr(data.soldTotal, 0));
        state.revenue = Math.max(0, numberOr(data.revenue, 0));

        const stock = data.stock;
        if (stock && typeof stock === 'object' && !Array.isArray(stock)) {
            for (const goods of GOODS) {
                const raw = (stock as Record<string, unknown>)[goods.id];
                const value = numberOr(raw, 0);
                state.stock[goods.id] = Math.min(goods.stockCap, Math.max(0, Math.floor(value)));
            }
        }
        return state;
    }
}

function numberOr(raw: unknown, fallback: number): number {
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}
