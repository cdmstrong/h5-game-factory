import { useState } from 'react';
import { motion } from 'motion/react';
import { formatNumber } from '../framework/hgf/core/number-format';
import { LEVELS } from '../game/data/game-data';
import type { GameSnapshot, UpgradeChoice } from '../game/domain/highway-state';

/**
 * HUD + 武器升级面板：纯 React DOM。
 * 不 import three；所有按钮只 dispatch，数值展示走 formatNumber。
 * 左上角只留核心读数，次要信息收进 ⏸ 暂停菜单。
 */
export type HighwayViewProps = {
    snapshot: GameSnapshot;
    onChooseUpgrade: (key: string) => void;
    onRestart: () => void;
    onBuyItem: (id: string) => void;
    /** 暂停菜单开关（由 view 层停 scene update） */
    onTogglePauseMenu: (open: boolean) => void;
    /** 回首页 */
    onHome: () => void;
    /** 波间事件选择 */
    onChooseEvent: (id: string) => void;
    /** 切换武器 */
    onSwitchWeapon: () => void;
    /** 进入指定关卡（胜利面板「下一关」用） */
    onStartLevel: (levelId: number) => void;
};

export function HighwayHud({ snapshot, onChooseUpgrade, onRestart, onBuyItem, onTogglePauseMenu, onHome, onChooseEvent, onSwitchWeapon, onStartLevel }: HighwayViewProps) {
    const expPct = Math.min(100, Math.round((snapshot.exp / snapshot.expNeed) * 100));
    const bossPct = snapshot.bossMaxHp > 0
        ? Math.max(0, Math.round((snapshot.bossHp / snapshot.bossMaxHp) * 100)) : 0;
    const [pauseOpen, setPauseOpen] = useState(false);
    const togglePause = (open: boolean): void => {
        setPauseOpen(open);
        onTogglePauseMenu(open);
    };
    const weaponLines: string[] = [
        `伤害 ${snapshot.weapon.damage} · 射速 ${snapshot.weapon.rate.toFixed(3)}s · 弹速 ${Math.round(snapshot.weapon.speed)}`,
        `枪管 ${snapshot.weapon.barrels} · 穿透 ${snapshot.weapon.pierce} · 暴击 ${Math.round(snapshot.weapon.crit * 100)}%`,
        `弹片 ${snapshot.weapon.shrapnel} · 磁力 ${snapshot.weapon.magnet > 0 ? '有' : '无'}`,
    ];
    return (
        <div className="pointer-events-none absolute inset-0 z-10 select-none">
            {/* 顶部读数 */}
            <div className="absolute left-3 flex flex-col gap-1" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
                <div className="text-lg font-black tabular-nums text-shop-text" style={{ textShadow: '0 2px 0 #000' }}>
                    击杀 {formatNumber(snapshot.score)} · 生命 {'♥'.repeat(Math.max(0, snapshot.hp))}
                </div>
                <div data-testid="wave-info" className="text-sm font-bold text-shop-accent">
                    {/* ∞ 只属于无尽模式；关卡模式哪怕打到第 12 波也不算无尽（旧逻辑只看 wave>=11 会误标） */}
                    {snapshot.gameMode === 'endless' && snapshot.wave >= 11 ? '∞ 无尽 · ' : ''}WAVE {snapshot.wave} · {snapshot.waveKills}/{snapshot.waveTarget}
                    {snapshot.gameMode === 'levels' && snapshot.levelTotal > 0 ? ` · 共 ${snapshot.levelTotal} 波` : ''}
                    {snapshot.waveBreak > 0 ? ' · 波间休整' : ''}
                    {snapshot.wave >= 4 ? ' · 精英出没' : ''}
                    {snapshot.bestWave > snapshot.wave ? ` · 最高 W${snapshot.bestWave}` : ''}
                </div>
                <div className="h-3 w-[220px] overflow-hidden rounded-lg border border-shop-border/60 bg-shop-panel/80">
                    <div className="h-full bg-shop-accent transition-[width] duration-150" style={{ width: `${expPct}%` }} />
                </div>
                <div className="text-[11px] font-bold tabular-nums text-shop-accent">
                    Lv.{snapshot.level} · EXP {snapshot.exp}/{snapshot.expNeed}
                </div>
                <div className="text-[10px] text-shop-dim">
                    枪管 {snapshot.weapon.barrels} · 伤害 {snapshot.weapon.damage}
                </div>
                {snapshot.toxicTime > 0 && (
                    <div data-testid="toxic-warning" className="text-[11px] font-bold text-shop-good">
                        ☣ 毒雾减速 ×{snapshot.fireRateMultiplier.toFixed(1)}
                    </div>
                )}
                {snapshot.shieldCharges > 0 && (
                    <div className="text-[11px] font-bold text-shop-accent">🛡 护盾 ×{snapshot.shieldCharges}</div>
                )}
                {snapshot.rampage && (
                    <div data-testid="rampage-badge" className="text-[11px] font-bold text-shop-warn">
                        🔥 狂暴 ×{snapshot.rampageMultiplier} · {snapshot.rampageTime.toFixed(0)}s
                    </div>
                )}
                {snapshot.freezeTime > 0 && (
                    <div data-testid="freeze-badge" className="text-[11px] font-bold text-shop-good">
                        ❄ 全场冰冻 · {snapshot.freezeTime.toFixed(1)}s
                    </div>
                )}
                {snapshot.pendingFreeze > 0 && snapshot.freezeTime <= 0 && (
                    <div data-testid="freeze-pending" className="text-[11px] font-bold text-shop-good">
                        ❄ 下波开场冰冻 · {snapshot.pendingFreeze.toFixed(0)}s
                    </div>
                )}
                <div data-testid="daily-badge" className="text-[10px] text-shop-dim">
                    {snapshot.daily.icon} {snapshot.daily.name}
                </div>
            </div>

            {/* 金币 + 暂停按钮 + 波间商店 */}
            <div className="absolute right-4 flex items-center gap-2" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
                <div data-testid="gold-badge" className="text-lg font-black tabular-nums text-shop-accent" style={{ textShadow: '0 2px 0 #000' }}>
                    💰 {formatNumber(snapshot.gold)}
                </div>
                <button data-testid="pause-button" onClick={() => togglePause(true)}
                    className="pointer-events-auto grid size-9 place-items-center rounded-lg border border-shop-border/60 bg-shop-panel/90 text-shop-dim">
                    ⏸
                </button>
            </div>

            {/* 武器模式切换（右下角） */}
            <button data-testid="weapon-switch" onClick={onSwitchWeapon}
                className={`pointer-events-auto absolute bottom-14 right-4 flex flex-col items-center rounded-xl border px-3 py-2 transition-colors ${
                    snapshot.switchCooldown > 0
                        ? 'border-shop-border/40 bg-shop-panel/60 text-shop-muted'
                        : 'border-shop-accent/70 bg-shop-panel/90 text-shop-text hover:border-shop-accent'
                }`}>
                <span className="text-lg leading-none">{snapshot.modeConfig.icon}</span>
                <span className="mt-0.5 text-[10px] font-bold">{snapshot.modeConfig.name}</span>
                <span className="text-[9px] text-shop-muted">{snapshot.switchCooldown > 0 ? `${snapshot.switchCooldown.toFixed(1)}s` : 'Q 切换'}</span>
            </button>
            {snapshot.waveBreak > 0 && !snapshot.gameOver && !snapshot.event && (
                <div data-testid="wave-shop" className="pointer-events-auto absolute bottom-16 left-1/2 z-20 flex -translate-x-1/2 gap-2">
                    {snapshot.daily.shopDisabled ? (
                        <div data-testid="shop-disabled" className="rounded-xl border border-shop-warn/50 bg-shop-panel/90 px-4 py-2 text-xs font-bold text-shop-warn">
                            🚫 今日商店关闭
                        </div>
                    ) : (
                        <>
                            <ShopButton id="nuke" icon="☢" name="核弹清屏" cost={60} gold={snapshot.gold} onBuy={onBuyItem} />
                            <ShopButton id="shield" icon="🛡" name="护盾 +1" cost={40} gold={snapshot.gold} onBuy={onBuyItem} />
                            <ShopButton id="freeze" icon="❄" name="冰冻 3 秒" cost={35} gold={snapshot.gold} onBuy={onBuyItem} />
                        </>
                    )}
                </div>
            )}

            {/* COMBO（金币行下方） */}
            <motion.div
                data-testid="combo"
                className="absolute right-4 text-2xl font-black text-shop-accent"
                style={{ top: 'calc(env(safe-area-inset-top, 0px) + 64px)', textShadow: '0 3px 0 #7a3a08' }}
                animate={{ opacity: snapshot.combo >= 3 ? 1 : 0, scale: snapshot.combo >= 3 ? 1 : 0.7 }}
            >
                {snapshot.combo >= 3 ? `COMBO ×${snapshot.combo}` : ''}
            </motion.div>

            {/* BOSS 血条 */}
            {snapshot.waveBoss && snapshot.bossMaxHp > 0 && (
                <div data-testid="boss-bar" className="absolute left-1/2 top-3 w-[min(80%,420px)] -translate-x-1/2 text-center">
                    <div className={`mb-1 text-xs font-black tracking-widest ${snapshot.bossEnraged ? 'text-shop-warn' : 'text-shop-warn/90'}`}>
                        {snapshot.bossEnraged ? '👑 尸潮领主 · 狂暴！' : '👑 尸潮领主'} · {snapshot.bossHp}/{snapshot.bossMaxHp}
                    </div>
                    <div className="h-3 overflow-hidden rounded-lg border border-shop-warn/60 bg-shop-panel/80">
                        <div className={`h-full transition-[width] duration-150 ${snapshot.bossEnraged ? 'animate-pulse bg-shop-warn' : 'bg-shop-warn'}`}
                            style={{ width: `${bossPct}%` }} />
                    </div>
                    {snapshot.bossEnraged && (
                        <div data-testid="boss-enraged" className="mt-0.5 text-[10px] font-bold text-shop-warn">
                            ⚠ 领主加速冲锋 · 酸弹更密
                        </div>
                    )}
                </div>
            )}

            {/* 操作提示 */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-shop-dim">
                鼠标/手指瞄准 · 按住开火 · 击杀升级
            </div>

            {/* 波间随机事件：二选一 */}
            {snapshot.waveBreak > 0 && snapshot.event && !snapshot.gameOver && (
                <div data-testid="wave-event" className="pointer-events-auto absolute inset-0 z-30 grid place-items-center bg-black/75">
                    <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                        className="w-[min(88%,420px)] rounded-shop border-2 border-shop-good/70 bg-shop-panel p-5 text-center">
                        <div className="text-xl font-black text-shop-good">{snapshot.event.title}</div>
                        <div className="my-2 text-xs text-shop-dim">{snapshot.event.desc}</div>
                        <div className="flex gap-2">
                            {snapshot.event.choices.map((choice) => (
                                <button key={choice.id} data-testid={`event-${choice.id}`}
                                    onClick={() => onChooseEvent(choice.id)}
                                    className="flex-1 rounded-xl border border-shop-border/60 bg-shop-surface py-3 text-center transition-colors hover:border-shop-good">
                                    <div className="text-2xl">{choice.icon}</div>
                                    <div className="mt-1 text-xs font-bold text-shop-text">{choice.label}</div>
                                </button>
                            ))}
                        </div>
                    </motion.div>
                </div>
            )}

            {/* 暂停菜单：武器详情 + 本局统计 + 回首页 */}
            {pauseOpen && (
                <div data-testid="pause-menu" className="pointer-events-auto absolute inset-0 z-30 grid place-items-center bg-black/80" onClick={() => togglePause(false)}>
                    <div className="w-[min(88%,420px)] rounded-shop border-2 border-shop-border bg-shop-panel p-5 text-center" onClick={(e) => e.stopPropagation()}>
                        <div className="text-xl font-black tracking-widest text-shop-accent">⏸ 暂停</div>
                        <div className="mt-3 rounded-lg bg-shop-surface/80 p-3 text-left">
                            <div className="mb-1 text-[11px] font-bold text-shop-accent">武器详情（工坊+本局）</div>
                            {weaponLines.map((line, i) => (
                                <div key={i} className="text-[11px] tabular-nums text-shop-dim">{line}</div>
                            ))}
                        </div>
                        <div className="mt-2 grid grid-cols-3 gap-2">
                            <PauseStat label="击杀" value={String(snapshot.score)} />
                            <PauseStat label="波次" value={`W${snapshot.wave}`} />
                            <PauseStat label="金币" value={`💰${snapshot.gold}`} />
                        </div>
                        <div className="mt-4 flex flex-col gap-2">
                            <button data-testid="pause-resume" onClick={() => togglePause(false)}
                                className="rounded-lg bg-shop-accent py-2.5 text-sm font-black text-shop-bg">继续战斗</button>
                            <button data-testid="pause-restart" onClick={() => { togglePause(false); onRestart(); }}
                                className="rounded-lg border border-shop-border/70 bg-shop-surface py-2 text-sm font-bold text-shop-dim">重新开始</button>
                            <button data-testid="pause-home" onClick={() => { togglePause(false); onHome(); }}
                                className="rounded-lg border border-shop-border/70 bg-shop-surface py-2 text-sm font-bold text-shop-dim">回首页</button>
                        </div>
                    </div>
                </div>
            )}

            {/* 升级三选一 */}
            {snapshot.paused && !snapshot.gameOver && (
                <div data-testid="upgrade-panel" className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/70">
                    <motion.div
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="w-[min(92%,560px)] rounded-shop border-2 border-shop-accent bg-shop-panel p-4 text-center shadow-2xl"
                    >
                        <h2 className="m-0 text-2xl font-black tracking-widest text-shop-accent">⚙ 武器升级</h2>
                        <p className="m-0 mb-4 text-xs text-shop-dim">选择一项强化，立即生效</p>
                        <div className="grid grid-cols-3 gap-2">
                            {snapshot.choices.map((choice) => (
                                <UpgradeCard key={choice.key} choice={choice} onClick={() => onChooseUpgrade(choice.key)} />
                            ))}
                        </div>
                    </motion.div>
                </div>
            )}

            {/* 关卡胜利 */}
            {snapshot.victory && (
                <div data-testid="victory-panel" className="pointer-events-auto absolute inset-0 z-40 grid place-items-center bg-black/85">
                    {(() => {
                        const level = LEVELS.find((l) => l.id === snapshot.levelId) ?? LEVELS[0]!;
                        const next = LEVELS.find((l) => l.id === snapshot.levelId + 1);
                        const hasNext = next && snapshot.unlockedLevel >= next.id;
                        return (
                    <div className="rounded-shop border-2 border-shop-good bg-shop-panel p-6 text-center">
                        <div className="text-2xl font-black tracking-widest text-shop-good">🏁 通关成功！</div>
                        <div className="mt-1 text-xs text-shop-dim">{level.name} · {level.waves} 波</div>
                        <div data-testid="victory-stars" className="my-3 text-4xl tracking-widest text-shop-accent">
                            {'★'.repeat(snapshot.stars)}{'☆'.repeat(3 - snapshot.stars)}
                        </div>
                        <div className="text-sm text-shop-text">
                            剩余生命 {snapshot.hp} · 击杀 {formatNumber(snapshot.score)} · 科研点 +{snapshot.stars * level.starReward}
                        </div>
                        <div className="mt-4 flex flex-col gap-2">
                            {hasNext && (
                                <button data-testid="victory-next" onClick={() => onStartLevel(next.id)}
                                    className="rounded-lg bg-shop-accent px-4 py-2.5 text-sm font-black text-shop-bg">
                                    ➡ 下一关 · {next.name}
                                </button>
                            )}
                            {next && !hasNext && (
                                <div className="rounded-lg border border-shop-border/50 bg-shop-surface py-2 text-xs text-shop-muted">
                                    🔒 第 {next.id} 关 · 通关本关解锁
                                </div>
                            )}
                            <button data-testid="victory-home" onClick={onHome}
                                className="rounded-lg border border-shop-border/70 bg-shop-surface px-4 py-2 text-sm font-bold text-shop-dim">回首页</button>
                            <button data-testid="victory-restart" onClick={onRestart}
                                className="rounded-lg border border-shop-border/70 bg-shop-surface px-4 py-2 text-sm font-bold text-shop-dim">再打一局（无尽）</button>
                        </div>
                    </div>
                        );
                    })()}
                </div>
            )}

            {/* 游戏结束 */}
            {snapshot.gameOver && (
                <div data-testid="game-over" className="pointer-events-auto absolute inset-0 grid place-items-center bg-black/80">
                    <div className="rounded-shop border-2 border-shop-warn bg-shop-panel p-6 text-center">
                        <div className="text-2xl font-black text-shop-warn">游戏结束</div>
                        <div className="my-2 text-sm text-shop-text">击杀 {formatNumber(snapshot.score)} · 抵达 WAVE {snapshot.wave}</div>
                        <button data-testid="restart-button" onClick={onRestart}
                            className="rounded-lg bg-shop-accent px-4 py-2 text-sm font-bold text-shop-bg">
                            重新开始
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

function PauseStat({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-lg bg-shop-surface/80 px-1 py-1.5">
            <div className="text-[10px] text-shop-muted">{label}</div>
            <div className="text-sm font-bold tabular-nums text-shop-text">{value}</div>
        </div>
    );
}

function ShopButton({ id, icon, name, cost, gold, onBuy }: {
    id: string; icon: string; name: string; cost: number; gold: number; onBuy: (id: string) => void;
}) {
    const affordable = gold >= cost;
    return (
        <button data-testid={`shop-${id}`} onClick={() => onBuy(id)} disabled={!affordable}
            className={`flex flex-col items-center gap-0.5 rounded-xl border px-3 py-2 text-center transition-transform ${
                affordable
                    ? 'border-shop-accent/70 bg-shop-panel/95 text-shop-text hover:-translate-y-0.5'
                    : 'border-shop-border/40 bg-shop-panel/60 text-shop-muted'
            }`}>
            <span className="text-lg">{icon}</span>
            <span className="text-[10px] font-bold">{name}</span>
            <span className={`text-[10px] tabular-nums ${affordable ? 'text-shop-accent' : 'text-shop-muted'}`}>💰{cost}</span>
        </button>
    );
}

function UpgradeCard({ choice, onClick }: { choice: UpgradeChoice; onClick: () => void }) {
    return (
        <button data-testid={`upgrade-${choice.key}`} onClick={onClick}
            className="min-w-0 rounded-xl border border-shop-border/60 bg-shop-surface px-2 py-3 text-center transition-transform hover:-translate-y-1 hover:border-shop-accent break-words">
            <div className="text-2xl">{choice.icon}</div>
            <div className="mt-1 text-sm font-bold text-shop-accent">{choice.name}</div>
            <div className="mt-1 text-[11px] leading-5 text-shop-dim">{choice.desc}</div>
            <div className="mt-1 text-[11px] text-shop-warn">强化 {choice.level}/{choice.max}</div>
        </button>
    );
}
