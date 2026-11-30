import { Suspense, lazy, useEffect } from 'react';
import { motion } from 'motion/react';
import { ThreeHost } from './ui/ThreeHost';
import { GamePanel } from './ui/GamePanel';
import { useUiStore } from './state/ui-store';

/**
 * Phaser 用 **懒加载**：形态 3/4 的项目首屏不需要 Phaser。
 *
 * 实测：静态 import 会把 phaser（381 KB gzip）算进首屏依赖图，
 * 哪怕用户永远不会点那个切换按钮。
 */
const PhaserHost = lazy(() => import('./ui/PhaserHost').then((m) => ({ default: m.PhaserHost })));

export default function App() {
    const mode = useUiStore((s) => s.mode);
    const setMode = useUiStore((s) => s.setMode);

    useEffect(() => {
        (window as unknown as { __SPIKE_B_MODE__?: string }).__SPIKE_B_MODE__ = mode;
    }, [mode]);

    return (
        <div className="fixed inset-0 overflow-hidden">
            {mode === 'three' ? (
                <ThreeHost />
            ) : (
                <Suspense fallback={<div className="absolute inset-0 bg-hgf-bg" />}>
                    <PhaserHost />
                </Suspense>
            )}

            <GamePanel />

            <motion.div
                data-testid="mode-switch"
                layout
                className="absolute bottom-4 left-4 flex gap-2 rounded-xl border border-hgf-border/35 bg-hgf-panel/92 p-2"
            >
                {(['three', 'phaser'] as const).map((key) => (
                    <button
                        key={key}
                        onClick={() => setMode(key)}
                        className={`rounded-lg px-4.5 py-2 text-sm transition-colors ${
                            mode === key ? 'bg-hgf-accent text-[#0b1017]' : 'bg-[#22303f] text-hgf-dim hover:bg-[#2b3a4b]'
                        }`}
                    >
                        {key === 'three' ? 'Three + DOM' : 'Phaser + React'}
                    </button>
                ))}
            </motion.div>
        </div>
    );
}
