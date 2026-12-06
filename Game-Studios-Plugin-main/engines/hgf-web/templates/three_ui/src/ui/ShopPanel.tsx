import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { GameSnapshot, GoodsView } from '../game/domain/shop-state';
import { formatNumber } from '../framework/hgf/core/number-format';

/**
 * 店铺面板：形态 3 的 2D 界面（纯 React DOM）。
 *
 * 纪律：
 *   - 不 import three / 引擎类型
 *   - 不直接改状态：所有按钮都调 `onCommand(...)`
 *   - 数字走 formatNumber，不自己拼万/亿
 */

export type ShopPanelProps = {
    snapshot: GameSnapshot;
    /** 玩家点了某个展台/按钮 */
    onBuy: (id: string) => void;
    onUpgrade: () => void;
    /** 切换面板显示（小屏时收起） */
    collapsed: boolean;
    onToggle: () => void;
};

type Tab = 'goods' | 'upgrade';

export function ShopPanel({ snapshot, onBuy, onUpgrade, collapsed, onToggle }: ShopPanelProps) {
    const [tab, setTab] = useState<Tab>('goods');

    return (
        <motion.aside
            layout
            data-testid="shop-panel"
            className="pointer-events-auto absolute right-3 flex flex-col gap-3 rounded-shop border border-shop-border/60 bg-shop-panel/95 p-3 shadow-2xl backdrop-blur-md"
            style={{
                top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
                bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)',
                width: collapsed ? 56 : 336,
            }}
            transition={{ duration: 0.18 }}
        >
            <div className="flex items-center justify-between gap-2">
                {!collapsed && (
                    <div className="min-w-0">
                        <div className="truncate text-base font-bold">我的小店</div>
                        <div className="text-[11px] text-shop-muted">Three + DOM · 形态 3</div>
                    </div>
                )}
                <button
                    onClick={onToggle}
                    data-testid="panel-toggle"
                    aria-label={collapsed ? '展开面板' : '收起面板'}
                    className="grid size-9 shrink-0 place-items-center rounded-lg bg-shop-surface text-shop-dim transition-colors hover:bg-shop-border/50"
                >
                    {collapsed ? '‹' : '›'}
                </button>
            </div>

            {!collapsed && (
                <>
                    {/* 读数 */}
                    <div className="grid grid-cols-2 gap-2">
                        <Stat label="金币" value={formatNumber(snapshot.coins)} tone="accent" />
                        <Stat label="声望" value={formatNumber(snapshot.rep)} tone="good" />
                        <Stat label="客流/秒" value={snapshot.trafficPerSecond.toFixed(2)} tone="text" />
                        <Stat label="累计售出" value={formatNumber(snapshot.soldTotal)} tone="dim" />
                    </div>

                    {/* 标签页 */}
                    <div className="flex gap-1.5">
                        {(['goods', 'upgrade'] as const).map((key) => (
                            <button
                                key={key}
                                onClick={() => setTab(key)}
                                className={`flex-1 rounded-lg py-1.5 text-[13px] transition-colors ${
                                    tab === key
                                        ? 'bg-shop-accent text-[#06121b]'
                                        : 'bg-shop-surface text-shop-dim hover:bg-shop-border/40'
                                }`}
                            >
                                {key === 'goods' ? '货架' : '升级'}
                            </button>
                        ))}
                    </div>

                    <div className="relative min-h-0 flex-1">
                        <AnimatePresence mode="wait" initial={false}>
                            {tab === 'goods' ? (
                                <motion.div
                                    key="goods"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -8 }}
                                    transition={{ duration: 0.14 }}
                                    className="absolute inset-0 space-y-2 overflow-y-auto pr-1"
                                >
                                    {snapshot.goods.map((goods) => (
                                        <GoodsRow key={goods.id} goods={goods} onBuy={() => onBuy(goods.id)} />
                                    ))}
                                </motion.div>
                            ) : (
                                <motion.div
                                    key="upgrade"
                                    initial={{ opacity: 0, y: 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -8 }}
                                    transition={{ duration: 0.14 }}
                                    className="absolute inset-0"
                                >
                                    <UpgradeCard
                                        level={snapshot.level}
                                        coins={snapshot.coins}
                                        next={snapshot.nextUpgrade}
                                        onUpgrade={onUpgrade}
                                    />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </>
            )}
        </motion.aside>
    );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: 'accent' | 'good' | 'text' | 'dim' }) {
    const color =
        tone === 'accent'
            ? 'text-shop-accent'
            : tone === 'good'
              ? 'text-shop-good'
              : tone === 'dim'
                ? 'text-shop-dim'
                : 'text-shop-text';
    return (
        <div className="rounded-lg bg-shop-surface px-2.5 py-1.5">
            <div className="text-[11px] text-shop-muted">{label}</div>
            <div className={`text-lg font-bold tabular-nums ${color}`}>{value}</div>
        </div>
    );
}

function GoodsRow({ goods, onBuy }: { goods: GoodsView; onBuy: () => void }) {
    const full = goods.stock >= goods.stockCap;
    const disabled = !goods.unlocked || full;

    return (
        <div
            className={`flex items-center gap-2.5 rounded-xl border border-shop-border/40 bg-shop-surface p-2.5 ${
                goods.unlocked ? '' : 'opacity-55'
            }`}
        >
            <span
                aria-hidden
                className="size-8 shrink-0 rounded-md"
                style={{ background: `#${goods.color.toString(16).padStart(6, '0')}` }}
            />
            <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                    <span className="truncate text-sm font-bold">{goods.name}</span>
                    <span className="shrink-0 text-[11px] text-shop-muted">¥{goods.price}</span>
                </div>
                <div className="text-[11px] text-shop-dim tabular-nums">
                    {goods.unlocked ? `库存 ${goods.stock} / ${goods.stockCap}` : `声望 ${goods.unlockRep} 解锁`}
                </div>
                {/* 库存条 */}
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-shop-bg">
                    <div
                        className="h-full rounded-full bg-shop-accent transition-[width] duration-200"
                        style={{ width: `${Math.round((goods.stock / goods.stockCap) * 100)}%` }}
                    />
                </div>
            </div>
            <button
                onClick={onBuy}
                disabled={disabled}
                data-testid={`buy-${goods.id}`}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[12px] transition-colors ${
                    disabled
                        ? 'cursor-not-allowed bg-shop-border/40 text-shop-muted'
                        : 'bg-shop-accent text-[#06121b] hover:brightness-110 active:scale-[0.97]'
                }`}
            >
                {full ? '已满' : `进货 ¥${goods.cost}`}
            </button>
        </div>
    );
}

function UpgradeCard({
    level,
    coins,
    next,
    onUpgrade,
}: {
    level: number;
    coins: number;
    next?: { cost: number; trafficMultiplier: number };
    onUpgrade: () => void;
}) {
    if (!next) {
        return (
            <div className="rounded-xl bg-shop-surface p-3 text-center text-sm text-shop-dim">
                已达最高等级
            </div>
        );
    }

    const affordable = coins >= next.cost;
    return (
        <div className="space-y-2.5 rounded-xl bg-shop-surface p-3">
            <div className="flex items-baseline justify-between">
                <span className="text-sm text-shop-dim">当前等级</span>
                <span className="text-xl font-bold text-shop-accent">Lv.{level}</span>
            </div>
            <div className="h-px bg-shop-border/50" />
            <div className="text-[13px] leading-6 text-shop-text">
                升到 Lv.{level + 1}，客流 ×{next.trafficMultiplier}
            </div>
            <button
                onClick={onUpgrade}
                disabled={!affordable}
                data-testid="upgrade-button"
                className={`w-full rounded-lg py-2.5 text-sm transition-colors ${
                    affordable
                        ? 'bg-shop-accent text-[#06121b] hover:brightness-110 active:scale-[0.98]'
                        : 'cursor-not-allowed bg-shop-border/40 text-shop-muted'
                }`}
            >
                花费 ¥{formatNumber(next.cost)} 升级
            </button>
        </div>
    );
}
