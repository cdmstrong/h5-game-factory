import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { ThreeHost } from '../framework/hgf/ui-react/three-host';
import { createThreeInput } from '../framework/hgf/render-three/three-input';
import type { ThreeRuntime } from '../framework/hgf/render-three/three-runtime';
import { createShopScene, type ShopScene } from '../game/scene/shop-scene';
import type { GameSnapshot } from '../game/domain/shop-state';
import type { RuntimeBinding } from '../framework/hgf/ui-react/runtime-store';
import type { GameRuntime } from '../framework/hgf/app/game-runtime';
import { ShopPanel } from './ShopPanel';
import { Toast } from './Toast';
import { LocaleToggle } from './LocaleToggle';

export type ShopViewProps = {
    runtime: GameRuntime<any, GameSnapshot>;
    /** 在 React 之外创建的绑定（避免 StrictMode 双挂载建两个 store） */
    binding: RuntimeBinding<GameSnapshot>;
};

/**
 * 3D 商店视图：把 Three 宿主、输入拾取、DOM 面板缝在一起。
 *
 * 三条必须同时成立的约定：
 *   1. Three 自持唯一 rAF（ThreeHost 内部），React 不驱动渲染
 *   2. DOM 面板吃掉自己的点击（pointer-events: auto），不穿透到 canvas
 *   3. 3D 拾取只在 canvas 上发生，命中后 dispatch 命令
 */
export function ShopView({ runtime, binding }: ShopViewProps) {
    const snapshot = useStore(binding.store, (s) => s.snapshot);
    const shopRef = useRef<ShopScene | null>(null);
    const shopVersion = useRef(0);
    const [collapsed, setCollapsed] = useState(false);
    const [toast, setToast] = useState<{ id: number; text: string; kind: 'info' | 'warn' } | null>(null);
    const [, forceProbe] = useState(0);

    const showToast = (text: string, kind: 'info' | 'warn' = 'info'): void => {
        setToast({ id: Date.now(), text, kind });
    };

    // 命令结果 → toast
    useEffect(() => {
        return runtime.events.on('acted', ({ result }) => {
            if (result.msg) showToast(result.msg, result.ok ? 'info' : 'warn');
        });
    }, [runtime]);

    const handleReady = (three: ThreeRuntime): (() => void) => {
        const shop = createShopScene(three);
        shopRef.current = shop;
        shop.applySnapshot(runtime.getSnapshot());
        shopVersion.current += 1;
        forceProbe((n) => n + 1);

        const input = createThreeInput({
            renderer: three.renderer,
            camera: three.camera,
            scene: three.scene,
            pickables: () => [...shop.slots.values()],
            onPick: (hit) => {
                const id = hit.name.replace(/^goods:/, '');
                const view = runtime.getSnapshot().goods.find((g) => g.id === id);
                if (!view) return;
                if (!view.unlocked) {
                    showToast(`${view.name} 需要声望 ${view.unlockRep}`, 'warn');
                    return;
                }
                runtime.dispatch({ type: 'buy', payload: { id } });
            },
        });

        return () => {
            input.dispose();
            shop.dispose();
            shopRef.current = null;
        };
    };

    /**
     * 每帧：驱动 3D 动画 + 应用最新快照。
     *
     * 为什么在这里读 `runtime.getSnapshot()` 而不是 React state：
     * 每帧都要用最新值，用 state 会有一帧延迟；
     * 而且这个函数不进 React 的重渲染路径。
     */
    const handleFrame = (delta: number, elapsed: number): void => {
        const shop = shopRef.current;
        if (!shop) return;
        shop.update(delta, elapsed);
        shop.applySnapshot(runtime.getSnapshot());
    };

    return (
        <div className="fixed inset-0 overflow-hidden">
            <ThreeHost onReady={handleReady} onFrame={handleFrame} className="absolute inset-0" />

            <div className="pointer-events-none absolute right-3" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
                <LocaleToggle />
            </div>

            {/* 顶部读数条 */}
            <div
                className="pointer-events-none absolute left-3 flex gap-2"
                style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
            >
                <Chip label="金币" value={snapshot.coins.toString()} tone="accent" />
                <Chip label="声望" value={snapshot.rep.toString()} tone="good" />
            </div>

            <div
                className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-center text-[13px] text-shop-dim"
                style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}
            >
                点击 3D 展台可直接进货
            </div>

            <ShopPanel
                snapshot={snapshot}
                onBuy={(id) => runtime.dispatch({ type: 'buy', payload: { id } })}
                onUpgrade={() => runtime.dispatch({ type: 'upgrade' })}
                collapsed={collapsed}
                onToggle={() => setCollapsed((v) => !v)}
            />

            <Toast toast={toast} onDone={() => setToast(null)} />

            <DebugProbe snapshot={snapshot} getSlots={() => (shopRef.current ? [...shopRef.current.slots.keys()] : [])} />
        </div>
    );
}

function Chip({ label, value, tone }: { label: string; value: string; tone: 'accent' | 'good' }) {
    return (
        <div className="rounded-lg border border-shop-border/40 bg-shop-panel/90 px-2.5 py-1 backdrop-blur-sm">
            <span className="text-[10px] text-shop-muted">{label} </span>
            <span className={`text-sm font-bold tabular-nums ${tone === 'accent' ? 'text-shop-accent' : 'text-shop-good'}`}>
                {value}
            </span>
        </div>
    );
}

/** 调试探针：把快照与展台信息挂到 window，供 smoke 断言（只读） */
function DebugProbe({ snapshot, getSlots }: { snapshot: GameSnapshot; getSlots: () => number[] }) {
    useEffect(() => {
        (window as unknown as { __THREE_UI__?: unknown }).__THREE_UI__ = {
            coins: snapshot.coins,
            rep: snapshot.rep,
            level: snapshot.level,
            soldTotal: snapshot.soldTotal,
            slots: getSlots(),
            goods: snapshot.goods.map((g) => ({ id: g.id, stock: g.stock, unlocked: g.unlocked })),
        };
    }, [snapshot, getSlots]);

    return null;
}
