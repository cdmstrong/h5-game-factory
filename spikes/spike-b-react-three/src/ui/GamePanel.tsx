import { AnimatePresence, motion } from 'motion/react';
import { useUiStore } from '../state/ui-store';

/**
 * 形态 3 的 2D 界面：React DOM + Tailwind token + Zustand 订阅 + Motion 过渡。
 *
 * 这一版要验证的是"三个库能不能共存"，所以刻意各用一点：
 *   - Tailwind：所有样式，无内联 style
 *   - Zustand：面板自己订阅，不再靠 props 往下传
 *   - Motion：标签页切换、数字变化
 */
export function GamePanel() {
    const coins = useUiStore((s) => s.coins);
    const picked = useUiStore((s) => s.picked);
    const buy = useUiStore((s) => s.buy);
    const reset = useUiStore((s) => s.reset);
    const tab = useUiStore((s) => s.tab);
    const setTab = useUiStore((s) => s.setTab);

    return (
        <div className="pointer-events-auto absolute inset-y-4 right-4 flex w-80 flex-col gap-3 rounded-hgf border border-hgf-border/35 bg-hgf-panel/92 p-4 backdrop-blur-sm">
            <div className="flex items-baseline justify-between">
                <span className="text-lg font-bold text-hgf-text">小店面板</span>
                <span className="text-[13px] text-hgf-dim">形态 3 · Three + DOM</span>
            </div>

            <div className="flex gap-2">
                {(['shop', 'log'] as const).map((key) => (
                    <button
                        key={key}
                        onClick={() => setTab(key)}
                        className={`flex-1 rounded-lg py-2 text-sm font-hgf transition-colors ${
                            tab === key
                                ? 'bg-hgf-accent text-[#0b1017]'
                                : 'bg-[#22303f] text-hgf-dim hover:bg-[#2b3a4b]'
                        }`}
                    >
                        {key === 'shop' ? '经营' : '记录'}
                    </button>
                ))}
            </div>

            <div className="relative flex-1">
                <AnimatePresence mode="wait" initial={false}>
                    {tab === 'shop' ? (
                        <motion.div
                            key="shop"
                            initial={{ opacity: 0, x: -12 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 12 }}
                            transition={{ duration: 0.16 }}
                            className="flex h-full flex-col gap-2.5"
                        >
                            <div className="text-sm text-hgf-dim">金币</div>
                            <motion.div
                                key={coins}
                                initial={{ scale: 1.16, color: '#63d68b' }}
                                animate={{ scale: 1, color: '#54c2f0' }}
                                transition={{ duration: 0.28 }}
                                className="text-3xl font-bold tabular-nums"
                            >
                                {coins}
                            </motion.div>
                            <button
                                onClick={buy}
                                data-testid="buy-button"
                                className="rounded-[10px] bg-[#2b8ab8] py-3 text-base text-white transition-transform active:scale-[0.98]"
                            >
                                进货（+1 金币成本）
                            </button>
                            <button
                                onClick={reset}
                                className="rounded-[10px] border border-hgf-border/35 py-2.5 text-sm text-hgf-dim transition-colors hover:bg-white/5"
                            >
                                重置
                            </button>
                        </motion.div>
                    ) : (
                        <motion.div
                            key="log"
                            initial={{ opacity: 0, x: 12 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: -12 }}
                            transition={{ duration: 0.16 }}
                            className="space-y-1 text-sm leading-7 text-hgf-text"
                        >
                            <div>· Three 场景在底层，DOM 面板覆盖其上</div>
                            <div>· 点击蓝色立方体可触发射线拾取</div>
                            <div>
                                · 最近拾取：
                                <span className={picked ? 'text-hgf-good' : 'text-hgf-dim'}>{picked ?? '无'}</span>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
}
