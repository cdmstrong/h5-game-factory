/**
 * React 宿主组件：挂载 Three 运行时。
 *
 * 契约（来自 docs/04，Spike B 验证过）：
 *   1. 容器 div 由 React 提供，引擎只往里塞 canvas
 *   2. useEffect 里创建，cleanup 里 dispose —— 成对出现
 *   3. 不在 render 期做副作用
 *   4. 不把 renderer / scene 实例放进 store
 *   5. StrictMode 下必须能 mount → unmount → mount 而不残留
 *
 * 这个组件**只负责挂载**，场景内容由 `onReady` 回调交给调用方去搭。
 */

import { useEffect, useRef } from 'react';
import {
    createThreeRuntime,
    type ThreeRuntime,
    type ThreeRuntimeOptions,
} from '../render-three/three-runtime';
import { detectThreeCapability, createFallbackElement } from '../render-three/three-fallback';

export type ThreeHostProps = {
    /** 场景搭建回调：拿到 runtime 后往里加东西 */
    onReady?: (runtime: ThreeRuntime) => void | (() => void);
    /** 每帧回调 */
    onFrame?: ThreeRuntimeOptions['onFrame'];
    /** 上下文丢失 / 恢复 */
    onContextLost?: () => void;
    onContextRestored?: () => void;
    /** 强制降级（测试或省电模式） */
    forceFallback?: boolean;
    className?: string;
    testId?: string;
};

export function ThreeHost({
    onReady,
    onFrame,
    onContextLost,
    onContextRestored,
    forceFallback = false,
    className,
    testId = 'three-host',
}: ThreeHostProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);

    // 回调放进 ref：它们变化不该导致 runtime 重建（引擎实例必须稳定）
    const readyRef = useRef(onReady);
    const frameRef = useRef(onFrame);
    const lostRef = useRef(onContextLost);
    const restoredRef = useRef(onContextRestored);
    readyRef.current = onReady;
    frameRef.current = onFrame;
    lostRef.current = onContextLost;
    restoredRef.current = onContextRestored;

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        const capability = detectThreeCapability();
        if (forceFallback || !capability.supported) {
            const el = createFallbackElement({ text: capability.reason ?? '已进入简化模式' });
            container.appendChild(el);
            return () => {
                el.remove();
            };
        }

        const runtime = createThreeRuntime({
            container,
            onFrame: (delta, elapsed) => frameRef.current?.(delta, elapsed),
        });

        const offLost = runtime.onContextLost(() => lostRef.current?.());
        const offRestored = runtime.onContextRestored(() => restoredRef.current?.());

        // 场景内容由调用方搭；返回的函数用于它自己的清理
        const teardownScene = readyRef.current?.(runtime);

        return () => {
            offLost();
            offRestored();
            if (typeof teardownScene === 'function') teardownScene();
            runtime.dispose();
        };
    }, [forceFallback]);

    return (
        <div
            ref={containerRef}
            data-testid={testId}
            className={className}
            style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}
        />
    );
}
