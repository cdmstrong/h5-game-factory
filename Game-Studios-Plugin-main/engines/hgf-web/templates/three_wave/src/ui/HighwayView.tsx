import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { ThreeHost } from '../framework/hgf/ui-react/three-host';
import type { ThreeRuntime } from '../framework/hgf/render-three/three-runtime';
import type { GameRuntime } from '../framework/hgf/app/game-runtime';
import type { RuntimeBinding } from '../framework/hgf/ui-react/runtime-store';
import { createHighwayScene, type HighwayScene } from '../game/scene/highway-scene';
import type { GameSnapshot, HighwayState } from '../game/domain/highway-state';
import { HighwayHud } from './HighwayHud';
import { HomeScreen } from './HomeScreen';

export type HighwayViewProps = {
    runtime: GameRuntime<HighwayState, GameSnapshot>;
    binding: RuntimeBinding<GameSnapshot>;
};

type FloatText = { id: number; x: number; y: number; text: string; color: string; size: number };

/**
 * 视图：Three 画布 + DOM HUD。
 * Three 只有一个 rAF（ThreeHost 内部），React 只呈现快照与特效层。
 */
export function HighwayView({ runtime, binding }: HighwayViewProps) {
    const snapshot = useStore(binding.store, (s) => s.snapshot);
    const sceneRef = useRef<HighwayScene | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);
    const [stageRect, setStageRect] = useState({ left: 0, top: 0 });
    const audioRef = useRef<AudioContext | null>(null);
    const noiseRef = useRef<AudioBuffer | null>(null);
    const [floats, setFloats] = useState<FloatText[]>([]);
    const [cross, setCross] = useState({ x: 0, y: 0, on: false, pulse: 0 });
    const [flash, setFlash] = useState(0);
    const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
    /** 首页 → 关卡：默认停在首页，开始后再进关卡 */
    const [screen, setScreen] = useState<'home' | 'game'>('home');
    /** 战斗内暂停菜单（纯 UI 状态，不动 domain） */
    const [pausedByMenu, setPausedByMenu] = useState(false);
    const floatId = useRef(0);

    const sfx = useCallback((kind: string) => {
        const actx = audioRef.current;
        if (!actx || actx.state !== 'running') return;
        try {
            const t = actx.currentTime;
            const tone = (type: OscillatorType, f0: number, f1: number, dur: number, vol: number): void => {
                const o = actx.createOscillator(), g = actx.createGain();
                o.type = type;
                o.frequency.setValueAtTime(f0, t);
                o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
                g.gain.setValueAtTime(vol, t);
                g.gain.exponentialRampToValueAtTime(0.001, t + dur);
                o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur);
            };
            const hiss = (dur: number, vol: number, freq: number, filter: BiquadFilterType = 'lowpass'): void => {
                if (!noiseRef.current) return;
                const s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
                s.buffer = noiseRef.current; f.type = filter; f.frequency.value = freq;
                g.gain.setValueAtTime(vol, t);
                g.gain.exponentialRampToValueAtTime(0.001, t + dur);
                s.connect(f); f.connect(g); g.connect(actx.destination); s.start(t); s.stop(t + dur);
            };
            if (kind === 'shoot') { hiss(0.05, 0.055, 2400); tone('square', 150, 70, 0.045, 0.045); }
            else if (kind === 'hit') hiss(0.07, 0.085, 900, 'bandpass');
            else if (kind === 'crit') { tone('triangle', 880, 1400, 0.13, 0.1); hiss(0.06, 0.07, 2600); }
            else if (kind === 'kill') { hiss(0.14, 0.1, 520); tone('sine', 190, 55, 0.16, 0.09); }
            else if (kind === 'hurt') tone('sawtooth', 100, 45, 0.28, 0.11);
            else if (kind === 'shield') tone('square', 620, 420, 0.07, 0.07);
            else if (kind === 'boss') { tone('sawtooth', 110, 40, 0.5, 0.12); hiss(0.3, 0.09, 380); }
            else if (kind === 'wave') {
                tone('triangle', 392, 392, 0.1, 0.07);
                window.setTimeout(() => tone('triangle', 587, 587, 0.16, 0.08), 110);
            }
            else if (kind === 'level') {
                tone('triangle', 523, 523, 0.12, 0.09);
                window.setTimeout(() => tone('triangle', 659, 659, 0.12, 0.09), 90);
                window.setTimeout(() => tone('triangle', 784, 784, 0.22, 0.09), 180);
            }
        } catch { /* 音频不可用不影响玩法 */ }
    }, []);

    const initAudio = useCallback((): void => {
        try {
            if (!audioRef.current) {
                const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
                audioRef.current = new Ctx();
                const len = Math.floor(audioRef.current.sampleRate * 0.3);
                const buf = audioRef.current.createBuffer(1, len, audioRef.current.sampleRate);
                const data = buf.getChannelData(0);
                for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
                noiseRef.current = buf;
            }
            if (audioRef.current.state === 'suspended') void audioRef.current.resume();
        } catch { /* 无音频设备 */ }
    }, []);

    /* ---- BGM：纯 WebAudio 合成的暗黑低音 loop，零资源文件 ----
       两小节 8 步低音 + 偶发军鼓点缀；游戏时播放、首页/暂停时静音。 */
    const bgmRef = useRef<{ timer: number; gain: GainNode; step: number } | null>(null);
    const startBgm = useCallback((): void => {
        const actx = audioRef.current;
        if (!actx || actx.state !== 'running' || bgmRef.current) return;
        const gain = actx.createGain();
        gain.gain.value = 0.14;
        gain.connect(actx.destination);
        const bassLine = [55, 55, 65.4, 55, 49, 49, 58.3, 43.7];
        let step = 0;
        const playStep = (): void => {
            if (actx.state !== 'running') return;
            const t = actx.currentTime;
            const o = actx.createOscillator(), g = actx.createGain();
            o.type = 'sawtooth';
            o.frequency.value = bassLine[step % bassLine.length]!;
            g.gain.setValueAtTime(0.5, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
            const f = actx.createBiquadFilter();
            f.type = 'lowpass'; f.frequency.value = 320;
            o.connect(f); f.connect(g); g.connect(gain);
            o.start(t); o.stop(t + 0.3);
            // 每小节第 4/8 步军鼓点缀
            if (step % 8 === 3 || step % 8 === 7) {
                if (noiseRef.current) {
                    const s = actx.createBufferSource(), ng = actx.createGain(), nf = actx.createBiquadFilter();
                    s.buffer = noiseRef.current;
                    nf.type = 'highpass'; nf.frequency.value = 1800;
                    ng.gain.setValueAtTime(0.25, t);
                    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
                    s.connect(nf); nf.connect(ng); ng.connect(gain);
                    s.start(t); s.stop(t + 0.1);
                }
            }
            step += 1;
        };
        const timer = window.setInterval(playStep, 300);
        bgmRef.current = { timer, gain, step };
    }, []);
    const stopBgm = useCallback((): void => {
        const bgm = bgmRef.current;
        if (!bgm) return;
        window.clearInterval(bgm.timer);
        try { bgm.gain.gain.value = 0; bgm.gain.disconnect(); } catch { /* 已断开 */ }
        bgmRef.current = null;
    }, []);

    const pushFloat = useCallback((p: { x: number; y: number }, text: string, color: string, size: number): void => {
        const id = floatId.current + 1;
        floatId.current = id;
        setFloats((list) => [...list, { id, x: p.x, y: p.y, text, color, size }]);
        window.setTimeout(() => setFloats((list) => list.filter((f) => f.id !== id)), 750);
    }, []);

    const flashScreen = useCallback((alpha: number): void => {
        setFlash(alpha);
        window.setTimeout(() => setFlash(0), 60);
    }, []);

    const handleReady = useCallback((three: ThreeRuntime): (() => void) => {
        const highway = createHighwayScene(three, {
            runtime,
            onSfx: (kind: string) => sfx(kind),
            onFloatText: pushFloat,
            onFlash: flashScreen,
            onCrosshair: (x, y, firing) => setCross((c) => ({ x, y, on: true, pulse: firing ? c.pulse + 1 : c.pulse })),
        });
        sceneRef.current = highway;

        const canvas = three.renderer.domElement;
        const onMove = (e: PointerEvent): void => highway.setAimFromScreen(e.clientX, e.clientY);
        const onDown = (e: PointerEvent): void => {
            initAudio();
            highway.setAimFromScreen(e.clientX, e.clientY);
            highway.setFiring(true);
        };
        const onUp = (): void => highway.setFiring(false);
        const onKeyDown = (e: KeyboardEvent): void => {
            if (e.code === 'Space') { initAudio(); highway.setFiring(true); }
            if (e.code === 'KeyQ') runtime.dispatch({ type: 'switch-weapon' });
        };
        const onKeyUp = (e: KeyboardEvent): void => { if (e.code === 'Space') highway.setFiring(false); };
        canvas.addEventListener('pointermove', onMove);
        canvas.addEventListener('pointerdown', onDown);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        return () => {
            canvas.removeEventListener('pointermove', onMove);
            canvas.removeEventListener('pointerdown', onDown);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            highway.dispose();
            sceneRef.current = null;
        };
    }, [runtime, sfx, initAudio, pushFloat, flashScreen]);

    const handleFrame = useCallback((delta: number): void => {
        // 首页冻结 3D 推进（画面静止当背景），进关卡才更新
        if (screen === 'game' && !pausedByMenu) sceneRef.current?.update(delta);
    }, [screen, pausedByMenu]);

    // 命令结果 Toast：成功/失败都给一句反馈（金币不足/已达上限等不再"点了没反应"）
    useEffect(() => {
        return runtime.events.on('acted', ({ result }) => {
            if (!result.msg || result.ok) return;   // 成功的已有画面反馈（飘字/数值变化），只提示失败
            setToast({ id: Date.now(), text: result.msg });
        });
    }, [runtime]);
    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(null), 1800);
        return () => window.clearTimeout(timer);
    }, [toast]);

    // 游戏框位置：宽屏 letterbox 后，飘字/准星要换算到框内坐标
    useEffect(() => {
        const el = stageRef.current;
        if (!el) return;
        const update = () => {
            const r = el.getBoundingClientRect();
            setStageRect({ left: r.left, top: r.top });
        };
        update();
        const ro = new ResizeObserver(update);
        ro.observe(el);
        window.addEventListener('resize', update);
        return () => { ro.disconnect(); window.removeEventListener('resize', update); };
    }, []);

    // 验收钩子：仅开发构建暴露跳波命令，生产不挂全局
    useEffect(() => {
        if (import.meta.env.DEV) {
            (window as unknown as { __HW_TEST__?: unknown }).__HW_TEST__ = {
                setWave: (wave: number) => runtime.dispatch({ type: 'debug-wave', payload: { wave } }),
                grantExp: (amount: number) => runtime.dispatch({ type: 'debug-exp', payload: { amount } }),
                setGold: (amount: number) => runtime.dispatch({ type: 'debug-gold', payload: { amount } }),
                setHp: (amount: number) => runtime.dispatch({ type: 'debug-hp', payload: { amount } }),
                killPlayer: () => runtime.dispatch({ type: 'debug-kill' }),
                grantResearch: (amount: number) => runtime.dispatch({ type: 'debug-research', payload: { amount } }),
                setDaily: (id: string) => runtime.dispatch({ type: 'debug-daily', payload: { id } }),
                dispatch: (type: string, payload?: Record<string, unknown>) => runtime.dispatch({ type, payload }),
                spawnAllTypes: () => sceneRef.current?.spawnAllTypes(),
                forceDash: () => sceneRef.current?.forceDash() ?? false,
                realtimeStats: () => sceneRef.current?.stats() ?? null,
                triggerToxic: () => sceneRef.current?.triggerToxic(),
                forceSpit: () => sceneRef.current?.forceSpit() ?? false,
            };
        }
    }, [runtime]);

    // 调试探针：verify.cjs 用
    useEffect(() => {
        (window as unknown as { __THREE_UI__?: unknown }).__THREE_UI__ = {
            score: snapshot.score,
            hp: snapshot.hp,
            level: snapshot.level,
            exp: snapshot.exp,
            expNeed: snapshot.expNeed,
            combo: snapshot.combo,
            weapon: snapshot.weapon,
            paused: snapshot.paused,
            gameOver: snapshot.gameOver,
            wave: snapshot.wave,
            waveKills: snapshot.waveKills,
            waveTarget: snapshot.waveTarget,
            waveBreak: snapshot.waveBreak,
            waveBoss: snapshot.waveBoss,
            bossHp: snapshot.bossHp,
            bossMaxHp: snapshot.bossMaxHp,
            bossEnraged: snapshot.bossEnraged,
            toxicTime: snapshot.toxicTime,
            gold: snapshot.gold,
            freezeTime: snapshot.freezeTime,
            pendingFreeze: snapshot.pendingFreeze,
            shieldCharges: snapshot.shieldCharges,
            research: snapshot.research,
            metaLevels: snapshot.metaLevels,
            modules: snapshot.modules,
            startHp: snapshot.hp,
            critMultiplier: snapshot.critMultiplier,
            knockbackMul: snapshot.knockbackMul,
            bulletSizeAdd: snapshot.bulletSizeAdd,
            event: snapshot.event?.id ?? null,
            weaponMode: snapshot.weaponMode,
            switchCooldown: snapshot.switchCooldown,
            gameMode: snapshot.gameMode,
            victory: snapshot.victory,
            stars: snapshot.stars,
            levelId: snapshot.levelId,
            levelName: snapshot.levelName,
            levelTotal: snapshot.levelTotal,
            levelStars: snapshot.levelStars,
            unlockedLevel: snapshot.unlockedLevel,
            enemyHpMul: snapshot.enemyHpMul,
            levelPaletteRoad: snapshot.levelPalette.road,
            levelPalette: snapshot.levelPalette,
            enemyTypes: 9,
            eliteAffixes: 5,
            bestWave: snapshot.bestWave,
            daily: snapshot.daily.id,
            shopDisabled: snapshot.daily.shopDisabled,
            achievements: snapshot.achievements,
            bossesKilled: snapshot.bossesKilled,
            rampage: snapshot.rampage,
            rampageMultiplier: snapshot.rampageMultiplier,
            goldMultiplier: snapshot.goldMultiplier,
            expMultiplier: snapshot.expMultiplier,
            stats: sceneRef.current?.stats() ?? null,
        };
    }, [snapshot]);

    return (
        <div className="fixed inset-0 flex items-center justify-center overflow-hidden">
            <div className="hw-stage" ref={stageRef}>
            <ThreeHost onReady={handleReady} onFrame={handleFrame} className="absolute inset-0" />

            {/* 命中飘字：坐标相对游戏框 */}
            {floats.map((f) => (
                <div
                    key={f.id}
                    className="hw-float pointer-events-none z-20 font-black tabular-nums"
                    style={{ left: f.x - stageRect.left, top: f.y - stageRect.top, color: f.color, fontSize: f.size,
                        textShadow: '0 2px 0 #000', animation: 'hw-float .72s ease-out forwards' }}
                >{f.text}</div>
            ))}

            {/* 命令结果 Toast（失败提示） */}
            {toast && (
                <div key={toast.id}
                    className="pointer-events-none absolute left-1/2 top-[18%] z-30 -translate-x-1/2 whitespace-nowrap rounded-lg border border-shop-warn/60 bg-shop-panel/95 px-4 py-2 text-sm text-shop-warn backdrop-blur-sm"
                    data-testid="toast">
                    {toast.text}
                </div>
            )}

            {/* 冰冻提示：全屏淡蓝罩（僵尸被冻，玩家可继续输出） */}
            {snapshot.freezeTime > 0 && (
                <div data-testid="freeze-overlay" className="pointer-events-none absolute inset-0 z-10 bg-[#7ec8ff]" style={{ opacity: 0.18 }} />
            )}

            {/* 白屏闪：只在游戏框内闪 */}
            <div className="hw-flash pointer-events-none z-10 bg-white" style={{ opacity: flash, transition: 'opacity .13s' }} />

            {/* 准星：坐标相对游戏框 */}
            <div
                className="hw-cross pointer-events-none z-20 h-9 w-9"
                style={{ left: cross.x - stageRect.left, top: cross.y - stageRect.top,
                    transform: 'translate(-50%,-50%)', opacity: cross.on ? 1 : 0 }}
            >
                <div className="absolute left-[17px] top-0 h-9 w-0.5 bg-shop-accent" />
                <div className="absolute left-0 top-[17px] h-0.5 w-9 bg-shop-accent" />
            </div>

            {screen === 'home' ? (
                <HomeScreen
                    snapshot={snapshot}
                    onStart={(mode, levelId) => {
                        runtime.dispatch({ type: 'begin-game', payload: { mode, levelId } });
                        initAudio(); startBgm(); setScreen('game');
                    }}
                    onRestart={() => { runtime.dispatch({ type: 'restart' }); initAudio(); startBgm(); setScreen('game'); }}
                    onResearchBuy={(key) => runtime.dispatch({ type: 'research-buy', payload: { key } })}
                />
            ) : (
                <>
                    <HighwayHud
                        snapshot={snapshot}
                        onChooseUpgrade={(key) => runtime.dispatch({ type: 'choose-upgrade', payload: { key } })}
                        onRestart={() => runtime.dispatch({ type: 'restart' })}
                        onBuyItem={(id) => {
                            const result = runtime.dispatch({ type: 'buy-item', payload: { id } });
                            if (result.ok && id === 'nuke') sceneRef.current?.nuke();
                        }}
                        onTogglePauseMenu={(open) => setPausedByMenu(open)}
                        onHome={() => { stopBgm(); setPausedByMenu(false); setScreen('home'); }}
                        onChooseEvent={(id) => runtime.dispatch({ type: 'choose-event', payload: { id } })}
                        onSwitchWeapon={() => {
                            const result = runtime.dispatch({ type: 'switch-weapon' });
                            if (result.ok) sfx('level');
                        }}
                        onStartLevel={(levelId) => {
                            runtime.dispatch({ type: 'begin-game', payload: { mode: 'levels', levelId } });
                        }}
                    />
                    {/* 游戏结束后回首页 */}
                    {snapshot.gameOver && (
                        <button data-testid="back-home" onClick={() => { stopBgm(); setScreen('home'); }}
                            className="pointer-events-auto absolute bottom-24 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-shop-border/70 bg-shop-surface px-4 py-2 text-sm text-shop-dim">
                            返回首页
                        </button>
                    )}
                </>
            )}
            </div>
        </div>
    );
}
