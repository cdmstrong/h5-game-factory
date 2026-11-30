import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ENEMY_TYPES, MODULES, moduleCost, dailyModPreview, ACHIEVEMENTS, LEVELS, levelTrait } from '../game/data/game-data';
import type { GameSnapshot } from '../game/domain/highway-state';
import { LocaleToggle } from './LocaleToggle';

/**
 * 首页：单屏主界面 + 弹出菜单（关卡/工坊/每日/成就/图鉴/玩法）。
 * 每个菜单都是全屏遮罩层，内容控制在一屏内，可点遮罩或按钮关闭。
 */
export type HomeScreenProps = {
    snapshot: GameSnapshot;
    onStart: (mode: 'levels' | 'endless', levelId?: number) => void;
    onRestart: () => void;
    onResearchBuy: (key: string) => void;
};

type MenuId = 'levels' | 'workshop' | 'daily' | 'achievements' | 'codex' | 'howto' | null;

const TRAITS: Record<string, string> = {
    walker: '基准',
    runner: '高速',
    brute: '高血·减伤',
    toxic: '死亡留毒区',
    splitter: '死亡分裂',
    shield: '正面格挡',
    bomber: '远程投弹·蹲坑',
    charger: '中距冲锋·冲刺霸体',
    hauler: '死亡弹出驮卫',
};

const MENUS: readonly { id: Exclude<MenuId, null>; icon: string; label: string }[] = [
    { id: 'levels', icon: '🏁', label: '关卡' },
    { id: 'workshop', icon: '🔧', label: '工坊' },
    { id: 'daily', icon: '📅', label: '每日' },
    { id: 'achievements', icon: '🏆', label: '成就' },
    { id: 'codex', icon: '📖', label: '图鉴' },
    { id: 'howto', icon: '❓', label: '玩法' },
];

export function HomeScreen({ snapshot, onStart, onRestart, onResearchBuy }: HomeScreenProps) {
    const [menu, setMenu] = useState<MenuId>(null);
    const unlocked = snapshot.achievements.length;

    return (
        <motion.div
            data-testid="home-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="pointer-events-auto absolute inset-0 z-30 flex flex-col items-center bg-shop-bg/95 px-5 py-6 text-center"
        >
            {/* 标题 */}
            <div className="mt-3">
                <div className="text-[10px] font-bold tracking-[0.4em] text-shop-dim">CODE MODELING · H5</div>
                <h1 data-testid="home-title" className="mt-1.5 text-4xl font-black tracking-widest text-shop-accent"
                    style={{ textShadow: '0 4px 0 #7a3a08' }}>
                    {'{{GAME_NAME}}'}
                </h1>
                <div className="mt-2"><LocaleToggle /></div>
                <div className="text-xs font-bold tracking-[0.3em] text-shop-text">WAVE SHOOTER</div>
            </div>

            {/* 存档读数 */}
            <div data-testid="home-progress" className="mt-5 grid w-full max-w-[340px] grid-cols-3 gap-2">
                <Stat label="存档击杀" value={String(snapshot.score)} />
                <Stat label="最佳波次" value={`W${snapshot.bestWave}`} />
                <Stat label="科研点" value={`⚗${snapshot.research}`} />
            </div>

            {/*
              主操作区：一行三列。
              左栏贴左边缘、右栏贴右边缘、中央按钮组居中 —— 用 flex 行布局而不是
              absolute + top-1/2，否则侧栏会在整屏中部与中央内容重叠（实测压住「今日」条）。
            */}
            <div data-testid="home-menu-grid" className="mt-8 flex w-full flex-1 items-center justify-between gap-2 px-1">
                {/* 左侧：关卡 / 工坊 / 每日 */}
                <div className="flex flex-col gap-3">
                    {MENUS.slice(0, 3).map(({ id, icon, label }) => (
                        <MenuTile key={id} id={id} icon={icon} label={label} unlocked={unlocked} onOpen={setMenu} />
                    ))}
                </div>

                {/* 中央主按钮组 */}
                <div className="flex w-full max-w-[300px] flex-col gap-2.5">
                    <button data-testid="home-start-levels" onClick={() => setMenu('levels')}
                        className="rounded-xl bg-shop-accent py-3.5 text-base font-black tracking-widest text-shop-bg shadow-lg transition-transform hover:-translate-y-0.5 active:translate-y-0">
                        🏁 关卡模式
                    </button>
                    <button data-testid="home-start-endless" onClick={() => onStart('endless')}
                        className="rounded-xl border border-shop-accent/70 bg-shop-surface py-2.5 text-sm font-bold text-shop-text transition-colors hover:border-shop-accent">
                        ♾ 无尽模式{snapshot.bestWave > 1 ? ` · 最佳 W${snapshot.bestWave}` : ''}
                    </button>
                    <button data-testid="home-restart" onClick={onRestart}
                        className="rounded-xl border border-shop-border/70 bg-shop-surface py-2 text-sm font-bold text-shop-dim transition-colors hover:border-shop-accent hover:text-shop-text">
                        重新开始（清空进度）
                    </button>
                </div>

                {/* 右侧：成就 / 图鉴 / 玩法 */}
                <div className="flex flex-col gap-3">
                    {MENUS.slice(3).map(({ id, icon, label }) => (
                        <MenuTile key={id} id={id} icon={icon} label={label} unlocked={unlocked} onOpen={setMenu} />
                    ))}
                </div>
            </div>

            {/* 今日修饰速览（单行，详情在「每日」里） */}
            {(() => { const today = dailyModPreview()[0]!; return (
                <div data-testid="home-daily-today" className="mt-4 w-full max-w-[320px] rounded-lg border border-shop-good/40 bg-shop-panel/80 px-3 py-2 text-left text-[11px]">
                    <span className="text-shop-good">📅 今日 · {today.mod.icon} {today.mod.name}</span>
                    <span className="block text-[10px] text-shop-dim">{today.mod.desc}</span>
                </div>
            ); })()}

            <div className="mt-auto pt-4 text-[10px] text-shop-muted">纯 Three.js 代码建模 · 零模型文件</div>

            {/* —— 弹出菜单 —— */}
            <AnimatePresence>
                {menu && (
                    <motion.div
                        key={menu}
                        data-testid={`panel-${menu}`}
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 16 }}
                        transition={{ duration: 0.16 }}
                        className="absolute inset-0 z-40 flex flex-col bg-shop-bg/97 px-5 py-6 text-left"
                        onClick={() => setMenu(null)}
                    >
                        <div className="mx-auto flex w-full max-w-[400px] min-h-0 flex-1 flex-col" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-between pb-3">
                                <div className="text-lg font-black tracking-widest text-shop-accent">
                                    {MENUS.find((m) => m.id === menu)!.icon} {MENU_TITLES[menu]}
                                </div>
                                <button data-testid="menu-close" onClick={() => setMenu(null)}
                                    className="grid size-9 place-items-center rounded-lg bg-shop-surface text-shop-dim">✕</button>
                            </div>
                            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
                                {menu === 'levels' && <LevelsPanel snapshot={snapshot} onStart={onStart} />}
                                {menu === 'workshop' && <WorkshopPanel snapshot={snapshot} onResearchBuy={onResearchBuy} />}
                                {menu === 'daily' && <DailyPanel />}
                                {menu === 'achievements' && <AchievementsPanel snapshot={snapshot} />}
                                {menu === 'codex' && <CodexPanel />}
                                {menu === 'howto' && <HowtoPanel />}
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}

const MENU_TITLES: Record<Exclude<MenuId, null>, string> = {
    levels: '关卡选择', workshop: '武器工坊', daily: '每日挑战', achievements: '成就', codex: '敌人图鉴', howto: '玩法说明',
};

/** 两侧功能入口：方形图标块，成就带角标 */
function MenuTile({ id, icon, label, unlocked, onOpen }: {
    id: Exclude<MenuId, null>; icon: string; label: string; unlocked: number;
    onOpen: (id: Exclude<MenuId, null>) => void;
}) {
    return (
        <button data-testid={`menu-${id}`} onClick={() => onOpen(id)}
            className="relative flex size-[62px] flex-col items-center justify-center gap-0.5 rounded-xl border border-shop-border/50 bg-shop-surface/80 transition-colors hover:border-shop-accent">
            <span className="text-xl leading-none">{icon}</span>
            <span className="text-[10px] font-bold text-shop-dim">{label}</span>
            {id === 'achievements' && unlocked > 0 && (
                <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-shop-warn text-[8px] font-black text-shop-bg">{unlocked}</span>
            )}
        </button>
    );
}

function LevelsPanel({ snapshot, onStart }: { snapshot: GameSnapshot; onStart: (mode: 'levels' | 'endless', levelId?: number) => void }) {
    const [page, setPage] = useState(0);
    const PER_PAGE = 5;
    const pages = Math.ceil(LEVELS.length / PER_PAGE);
    const pageLevels = LEVELS.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
    const enemyName = (id: string): string => ENEMY_TYPES.find((e) => e.id === id)?.name ?? id;
    return (
        <div className="flex min-h-0 flex-col">
            {/* 关卡列表（单页 5 关） */}
            <div className="space-y-2">
                {pageLevels.map((level) => {
                    const unlocked = level.id <= snapshot.unlockedLevel;
                    const stars = snapshot.levelStars[level.id] ?? 0;
                    const trait = levelTrait(level.trait);
                    return (
                        <button key={level.id} data-testid={`level-${level.id}`} disabled={!unlocked}
                            onClick={() => unlocked && onStart('levels', level.id)}
                            className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                                unlocked ? 'border-shop-border/70 bg-shop-surface/80 hover:border-shop-accent'
                                    : 'border-shop-border/30 bg-shop-panel/50 opacity-60'
                            }`}>
                            <span className="grid size-11 shrink-0 place-items-center rounded-lg text-lg font-black"
                                style={{ background: level.palette.road, color: level.palette.line, border: `2px solid ${level.palette.edgeRed}` }}>
                                {unlocked ? level.id : '🔒'}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="flex items-baseline gap-1.5">
                                    <span className="text-sm font-bold text-shop-text">{level.name}</span>
                                    <span className="text-[10px] text-shop-good">{trait.icon} {trait.name}</span>
                                    <span className="ml-auto text-[10px] text-shop-accent">
                                        {unlocked ? (stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '未通关') : '🔒'}
                                    </span>
                                </span>
                                <span className="block truncate text-[10px] text-shop-dim">
                                    {level.waves} 波 · 血 ×{level.hpMul} · 主力：{level.featuredEnemies.map((id) => enemyName(id)).join('/')}
                                </span>
                                <span className="block truncate text-[10px] text-shop-muted">{trait.desc}</span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* 分页 */}
            <div className="mt-3 flex items-center justify-center gap-2">
                <button data-testid="levels-prev" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}
                    className="rounded-lg border border-shop-border/60 bg-shop-surface px-3 py-1.5 text-sm text-shop-dim disabled:opacity-40">‹</button>
                <span className="text-xs tabular-nums text-shop-muted">{page + 1} / {pages}</span>
                <button data-testid="levels-next" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1}
                    className="rounded-lg border border-shop-border/60 bg-shop-surface px-3 py-1.5 text-sm text-shop-dim disabled:opacity-40">›</button>
            </div>
            <div className="pt-1 text-center text-[10px] text-shop-muted">通关当前关卡解锁下一关；每关按剩余生命结算 1~3 星。</div>
        </div>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-lg border border-shop-border/50 bg-shop-surface/70 px-1 py-2">
            <div className="text-[10px] text-shop-muted">{label}</div>
            <div className="text-sm font-bold tabular-nums text-shop-text">{value}</div>
        </div>
    );
}

/* ---------------- 各菜单面板 ---------------- */

function WorkshopPanel({ snapshot, onResearchBuy }: { snapshot: GameSnapshot; onResearchBuy: (key: string) => void }) {
    return (
        <div>
            <div className="mb-2 text-xs text-shop-dim">
                永久模块 · 与关卡内三选一零重叠 · 跨局保留
            </div>
            <div className="mb-2 flex items-center justify-between text-xs">
                <span className="text-shop-dim">科研点强化跨局保留，进关自动生效</span>
                <span data-testid="research-points" className="font-black tabular-nums text-shop-good">⚗ {snapshot.research}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
                {MODULES.map((module) => {
                    const lv = snapshot.modules[module.key] ?? 0;
                    const maxed = lv >= module.max;
                    const cost = moduleCost(lv);
                    const affordable = !maxed && snapshot.research >= cost;
                    return (
                        <button key={module.key} data-testid={`research-${module.key}`} onClick={() => onResearchBuy(module.key)} disabled={!affordable}
                            className={`flex items-center gap-1.5 rounded-lg border px-2 py-2 text-left transition-colors ${
                                affordable ? 'border-shop-border/70 bg-shop-surface/80 hover:border-shop-accent' : 'border-shop-border/30 bg-shop-panel/50 opacity-70'
                            }`}>
                            <span className="text-base">{module.icon}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[11px] font-bold text-shop-text">{module.name}</span>
                                <span className="block truncate text-[10px] text-shop-dim">{module.desc}</span>
                                <span className="block text-[10px] text-shop-muted">Lv.{lv}/{module.max}</span>
                            </span>
                            <span className={`shrink-0 text-[10px] tabular-nums ${maxed ? 'text-shop-good' : affordable ? 'text-shop-accent' : 'text-shop-muted'}`}>
                                {maxed ? 'MAX' : `⚗${cost}`}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

function DailyPanel() {
    return (
        <div className="space-y-2">
            {dailyModPreview().map(({ mod, when }) => (
                <div key={`${mod.id}-${when}`} className={`rounded-lg border px-3 py-2 ${when === '今天' ? 'border-shop-good/50 bg-shop-good/10' : 'border-shop-border/40 bg-shop-surface/60'}`}>
                    <div className="flex items-center gap-2">
                        <span className="text-base">{mod.icon}</span>
                        <span className={`text-sm font-bold ${when === '今天' ? 'text-shop-text' : 'text-shop-dim'}`}>{mod.name}</span>
                        <span className="ml-auto text-[10px] text-shop-muted">{when}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-shop-dim">{mod.desc}</div>
                </div>
            ))}
        </div>
    );
}

function AchievementsPanel({ snapshot }: { snapshot: GameSnapshot }) {
    return (
        <div>
            <div className="mb-2 text-xs text-shop-dim">
                累计击破领主 {snapshot.bossesKilled} · 解锁 {snapshot.achievements.length}/{ACHIEVEMENTS.length} · 完成奖励科研点
            </div>
            <div className="grid grid-cols-2 gap-1.5">
                {ACHIEVEMENTS.map((achievement) => {
                    const done = snapshot.achievements.includes(achievement.id);
                    return (
                        <div key={achievement.id} className={`rounded-lg border px-2.5 py-2 ${done ? 'border-shop-good/60 bg-shop-good/10' : 'border-shop-border/30 bg-shop-panel/50 opacity-60'}`}>
                            <div className="flex items-center gap-1.5">
                                <span className="text-base">{done ? achievement.icon : '🔒'}</span>
                                <span className={`text-[11px] font-bold ${done ? 'text-shop-good' : 'text-shop-muted'}`}>{achievement.name}</span>
                                <span className="ml-auto text-[10px] text-shop-accent">⚗{achievement.reward}</span>
                            </div>
                            <div className="mt-0.5 text-[10px] leading-4 text-shop-dim">{achievement.desc}</div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function CodexPanel() {
    return (
        <div className="grid grid-cols-2 gap-1.5">
            {ENEMY_TYPES.map((type) => (
                <div key={type.id} className="rounded-lg border border-shop-border/40 bg-shop-surface/70 px-2.5 py-2">
                    <div className="flex items-center gap-1.5">
                        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: type.accent }} />
                        <span className="text-[11px] font-bold text-shop-text">{type.name}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-shop-dim">{TRAITS[type.trait]}</div>
                </div>
            ))}
            <div className="col-span-2 rounded-lg border border-shop-warn/50 bg-shop-warn/10 px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                    <span className="h-3 w-3 shrink-0 rounded-sm bg-shop-warn" />
                    <span className="text-[11px] font-bold text-shop-warn">尸潮领主 · BOSS</span>
                    <span className="ml-auto text-[10px] text-shop-muted">每 5 波 · 召唤小怪 · 掉技能箱</span>
                </div>
            </div>
        </div>
    );
}

function HowtoPanel() {
    return (
        <ul className="space-y-2.5 text-[12px] leading-5 text-shop-dim">
            <li>🎯 <b className="text-shop-text">瞄准开火</b> —— 鼠标/手指左右移动瞄准，按住开火（空格也可以）</li>
            <li>⚡ <b className="text-shop-text">武器升级</b> —— 击杀攒经验，满级暂停并从三张卡中选一张强化；波间休整 2 秒可用金币买道具</li>
            <li>🌊 <b className="text-shop-text">波次</b> —— 清完目标进入下一波；每 5 波 BOSS 掉技能箱，打中箱子拾取技能</li>
            <li>⚠ <b className="text-shop-text">尸潮冲锋</b> —— 第 7 波起每 5 波突发疾行尸海，注意留弹幕宽度</li>
            <li>🧬 <b className="text-shop-text">精英怪</b> —— 第 4 波起出现带词条精英（发光标记），奖励翻倍但机制各异</li>
            <li>⚗ <b className="text-shop-text">科研点</b> —— 每局结束按击杀/波次结算，在工坊买永久强化</li>
            <li>💀 <b className="text-shop-text">失败</b> —— 僵尸撞炮台扣 1 生命，5 点用完游戏结束</li>
        </ul>
    );
}
