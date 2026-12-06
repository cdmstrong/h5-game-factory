import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import type { Game } from '../app/game';
import type { MayorSnapshot, PolicyView } from '../game/domain/mayor-state';
import { formatNumber } from '../framework/hgf/core/number-format';
import { LocaleToggle } from './LocaleToggle';

/**
 * 市政厅界面：读数区 + 政策清单 + 市长日记。
 *
 * 纪律（与其它模板一致）：
 *   - 只 dispatch，不改状态
 *   - 数字走 formatNumber
 *   - 颜色只从 @theme token 出
 */
export function MayorView({ game }: { game: Game }) {
    const snapshot = useStore(game.binding.store, (s) => s.snapshot);

    return (
        <div
            className="mx-auto flex h-full max-w-[520px] flex-col px-4"
            style={{
                paddingTop: 'calc(var(--safe-top) + 12px)',
                paddingBottom: 'calc(var(--safe-bottom) + 12px)',
            }}
        >
            <CityHeader snapshot={snapshot} />
            <div className="mt-3 grid grid-cols-2 gap-2">
                <StatCard
                    label="财政"
                    value={`${formatNumber(snapshot.coins)} 万`}
                    sub={`月收 ${snapshot.monthlyIncome - snapshot.monthlyExpense >= 0 ? '+' : ''}${snapshot.monthlyIncome - snapshot.monthlyExpense} 万`}
                    tone={snapshot.coins < 0 ? 'warn' : 'ink'}
                />
                <ApprovalCard approval={snapshot.approval} streak={snapshot.lowApprovalStreak} />
            </div>
            <PolicyList snapshot={snapshot} onEnact={game.runtime} />
            <Diary snapshot={snapshot} />
        </div>
    );
}

function CityHeader({ snapshot }: { snapshot: MayorSnapshot }) {
    return (
        <div className="flex items-baseline justify-between border-b border-hall-line pb-2">
            <div>
                <div className="flex items-center gap-2">
                    <div className="text-lg font-bold">市长养成日记</div>
                    <LocaleToggle />
                </div>
                <div className="text-[11px] text-hall-dim">
                    第 {snapshot.year} 年 {snapshot.month} 月 · {snapshot.levelName}（Lv.{snapshot.level}）
                </div>
            </div>
            <div className="text-right text-[11px] text-hall-dim">
                建设 {snapshot.totalGrowth}
                <br />
                售出 {snapshot.activePolicies.length} 项施政
            </div>
        </div>
    );
}

function StatCard({
    label,
    value,
    sub,
    tone,
}: {
    label: string;
    value: string;
    sub: string;
    tone: 'ink' | 'warn' | 'good';
}) {
    const color = tone === 'warn' ? 'text-hall-warn' : tone === 'good' ? 'text-hall-good' : 'text-hall-ink';
    return (
        <div className="paper rounded-hall border border-hall-line px-3 py-2">
            <div className="text-[11px] text-hall-dim">{label}</div>
            <div className={`text-xl font-bold tabular-nums ${color}`}>{value}</div>
            <div className="text-[11px] text-hall-dim tabular-nums">{sub}</div>
        </div>
    );
}

function ApprovalCard({ approval, streak }: { approval: number; streak: number }) {
    const danger = streak > 0;
    const tone = approval >= 60 ? 'text-hall-good' : approval >= 30 ? 'text-hall-ink' : 'text-hall-warn';
    return (
        <div className="paper rounded-hall border border-hall-line px-3 py-2">
            <div className="flex items-baseline justify-between">
                <div className="text-[11px] text-hall-dim">民意</div>
                {danger && <div className="text-[10px] font-bold text-hall-warn">弹劾预警 {streak}/3</div>}
            </div>
            <div className={`text-xl font-bold tabular-nums ${tone}`}>{approval}%</div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-hall-line">
                <div
                    className={`h-full rounded-full transition-[width] duration-300 ${approval >= 30 ? 'bg-hall-good' : 'bg-hall-warn'}`}
                    style={{ width: `${approval}%` }}
                />
            </div>
        </div>
    );
}

function PolicyList({ snapshot, onEnact }: { snapshot: MayorSnapshot; onEnact: Game['runtime'] }) {
    return (
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1" data-testid="policy-list">
            <div className="mb-1.5 text-[11px] font-bold text-hall-dim">施政（点击实施 / 撤销）</div>
            <div className="space-y-1.5">
                {snapshot.policies.map((policy) => (
                    <PolicyRow key={policy.id} policy={policy} onEnact={onEnact} />
                ))}
            </div>
        </div>
    );
}

function PolicyRow({ policy, onEnact }: { policy: PolicyView; onEnact: Game['runtime'] }) {
    // 激活态的按钮要能点（撤销），只有真正锁住的才禁用。
    // 之前直接用 policy.locked 当 disabled，导致"点自己撤销"永远点不动——
    // isPolicyAvailable 对已激活政策返回"已实施"，locked 为 true（实测踩到）。
    const disabled = policy.locked && !policy.active;
    const effect = describeEffect(policy.perMonth);

    const handleClick = (): void => {
        if (disabled) return;
        onEnact.dispatch({
            type: policy.active ? 'repeal' : 'enact',
            payload: { id: policy.id },
        });
    };

    return (
        <button
            onClick={handleClick}
            disabled={disabled}
            data-testid={`policy-${policy.id}`}
            className={`paper w-full rounded-hall border px-3 py-2 text-left transition-colors ${
                policy.active
                    ? 'border-hall-accent/70 ring-1 ring-hall-accent/30'
                    : disabled
                      ? 'border-hall-line opacity-55'
                      : 'border-hall-line hover:border-hall-dim'
            }`}
        >
            <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold">
                    {policy.active && <span className="mr-1 text-hall-accent">●</span>}
                    {policy.name}
                </span>
                <span className="shrink-0 text-[11px] tabular-nums text-hall-dim">
                    {policy.active ? '撤销' : policy.cost > 0 ? `¥${policy.cost} 万` : '免费'}
                </span>
            </div>
            <div className="mt-0.5 text-[12px] text-hall-dim">{policy.desc}</div>
            <div className="mt-0.5 flex items-baseline justify-between text-[11px] tabular-nums">
                <span className="text-hall-gold">{effect}</span>
                {policy.lockReason && <span className="text-hall-warn">{policy.lockReason}</span>}
            </div>
        </button>
    );
}

function describeEffect(perMonth: PolicyView['perMonth']): string {
    const parts: string[] = [];
    if (perMonth.coins !== undefined) parts.push(`财政 ${perMonth.coins >= 0 ? '+' : ''}${perMonth.coins}/月`);
    if (perMonth.approval !== undefined) parts.push(`民意 ${perMonth.approval >= 0 ? '+' : ''}${perMonth.approval}`);
    if (perMonth.growth !== undefined) parts.push(`建设 ${perMonth.growth >= 0 ? '+' : ''}${perMonth.growth}/月`);
    return parts.join(' · ') || '无持续效果';
}

function Diary({ snapshot }: { snapshot: MayorSnapshot }) {
    const entries = [...snapshot.diary].reverse().slice(0, 12);

    return (
        <div className="mt-2 shrink-0" data-testid="diary">
            <div className="mb-1 text-[11px] font-bold text-hall-dim">市长日记</div>
            <div className="paper max-h-[26vh] space-y-1 overflow-y-auto rounded-hall border border-hall-line p-2.5">
                {entries.map((entry, index) => (
                    <div key={`${entry.month}-${index}`} className="text-[12px] leading-5">
                        <span className="mr-1.5 tabular-nums text-hall-dim">
                            {Math.floor((entry.month - 1) / 12) + 1}年{((entry.month - 1) % 12) + 1}月
                        </span>
                        <span
                            className={
                                entry.kind === 'warning'
                                    ? 'text-hall-warn'
                                    : entry.kind === 'milestone'
                                      ? 'font-bold text-hall-gold'
                                      : entry.kind === 'event'
                                        ? 'text-hall-ink'
                                        : 'text-hall-dim'
                            }
                        >
                            {entry.text}
                        </span>
                    </div>
                ))}
                {entries.length === 0 && <div className="text-[12px] text-hall-dim">日记还是空白的……</div>}
            </div>
        </div>
    );
}

/** 结束画面：弹劾 / 传奇 */
export function GameOverOverlay({ game }: { game: Game }) {
    const snapshot = useStore(game.binding.store, (s) => s.snapshot);
    if (!snapshot.gameOver) return null;

    const isLegend = snapshot.gameOver.reason === 'legend';

    return (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-6 backdrop-blur-sm">
            <div
                className="paper w-full max-w-[400px] rounded-hall border border-hall-line p-5 text-center shadow-2xl"
                data-testid="game-over"
            >
                <div className={`text-2xl font-bold ${isLegend ? 'text-hall-gold' : 'text-hall-warn'}`}>
                    {snapshot.gameOver.title}
                </div>
                <p className="mt-3 text-[13px] leading-6 text-hall-ink">{snapshot.gameOver.text}</p>
                <p className="mt-2 text-[12px] text-hall-dim">
                    任期 {Math.floor(snapshot.elapsedMonths / 12)} 年 {snapshot.elapsedMonths % 12} 个月 ·
                    最终达成 {snapshot.levelName}
                </p>
                <button
                    onClick={() => void game.restart()}
                    data-testid="restart-button"
                    className="mt-4 w-full rounded-lg bg-hall-accent py-2.5 text-sm text-white transition-transform active:scale-[0.98]"
                >
                    开启新一任
                </button>
            </div>
        </div>
    );
}

/** 月度提示（事件 / 决策的 toast） */
export function ToastHost({ game }: { game: Game }) {
    const [toast] = useStateToast(game);

    return (
        <div
            className="pointer-events-none fixed inset-x-0 z-40 flex justify-center transition-all duration-150"
            style={{ top: 'calc(var(--safe-top) + 8px)', opacity: toast ? 1 : 0, transform: toast ? 'translateY(0)' : 'translateY(-8px)' }}
        >
            {toast && (
                <div data-testid="toast" className="max-w-[86%] rounded-lg border border-hall-line bg-hall-paper/95 px-3.5 py-2 text-[12px] shadow-lg">
                    {toast.text}
                </div>
            )}
        </div>
    );
}

function useStateToast(game: Game) {
    const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

    useEffect(() => {
        return game.runtime.events.on('message', ({ text }) => {
            setToast({ id: Date.now(), text });
        });
    }, [game.runtime]);

    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), 2400);
        return () => window.clearTimeout(timer);
    }, [toast]);

    return [toast, setToast] as const;
}
