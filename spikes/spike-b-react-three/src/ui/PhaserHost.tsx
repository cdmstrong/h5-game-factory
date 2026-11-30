import { useEffect, useRef } from 'react';
import type Phaser from 'phaser';
import { startPhaserGame } from '../game/main';
import { probe } from '../probe/registry';

/**
 * 官方 template-react-ts 的 PhaserGame 结构（forwardRef + useLayoutEffect），
 * 但去掉两处 demo 味道：
 *   1. 不把 scene 暴露给 UI 层随便调方法
 *   2. 不用全局 EventBus，改成明确的 DOM 事件 / 回调
 */
export function PhaserHost() {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const gameRef = useRef<Phaser.Game | null>(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) {
            probe.fail('PhaserHost 容器存在', 'containerRef.current 为空');
            return;
        }

        // StrictMode 会 mount → unmount → mount，这里要能重复创建不残留
        const existing = container.querySelector('canvas');
        if (existing) {
            probe.fail('StrictMode 下没有残留 canvas', `挂载时已存在 ${container.querySelectorAll('canvas').length} 个 canvas`);
        }

        const game = startPhaserGame(container);
        gameRef.current = game;

        let gameCount = 0;
        const onReady = () => {
            gameCount += 1;
            probe.pass('Phaser 场景启动', `第 ${gameCount} 次 ready`);

            const canvasCount = container.querySelectorAll('canvas').length;
            if (canvasCount === 1) {
                probe.pass('容器内 canvas 数量', '1 个（StrictMode 未重复挂载）');
            } else {
                probe.fail('容器内 canvas 数量', `${canvasCount} 个（疑似重复挂载）`);
            }
        };

        const onSceneReady = (event: Event) => {
            const detail = (event as CustomEvent<{ key: string }>).detail;
            probe.pass('React 收到 scene-ready 事件', `scene=${detail.key}`);
        };

        game.events.once('ready', onReady);
        window.addEventListener('spike-b:scene-ready', onSceneReady);

        const cleanup = () => {
            window.removeEventListener('spike-b:scene-ready', onSceneReady);
            if (gameRef.current) {
                gameRef.current.destroy(true);
                gameRef.current = null;
            }
            // destroy 后同步检查，避免"以为销毁了其实还在"
            const left = container.querySelectorAll('canvas').length;
            if (left === 0) probe.pass('game.destroy(true) 后 canvas 已移除', '0 个残留');
            else probe.fail('game.destroy(true) 后 canvas 已移除', `${left} 个残留`);
        };

        return cleanup;
    }, []);

    return (
        <div
            ref={containerRef}
            data-testid="phaser-host"
            style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
        />
    );
}
