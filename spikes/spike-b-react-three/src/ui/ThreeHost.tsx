import { useEffect, useRef } from 'react';
import { createThreeRuntime } from '../three/three-runtime';
import { probe } from '../probe/registry';
import { useUiStore } from '../state/ui-store';

/**
 * 形态 3/4 的 Three 宿主：容器 div 由 React 提供，Three 自己管 canvas。
 *
 * 注意：它**不接收 props**，拾取结果直接写进 Zustand。
 * 这样宿主组件不会因为父组件状态变化而重渲染（引擎实例必须稳定）。
 */
export function ThreeHost() {
    const containerRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) {
            probe.fail('ThreeHost 容器存在', 'containerRef.current 为空');
            return;
        }

        if (container.querySelectorAll('canvas').length > 0) {
            probe.fail('Three 挂载前无残留 canvas', '已有 canvas');
        }

        const runtime = createThreeRuntime(container);
        probe.pass('Three runtime 创建', `canvas ${runtime.renderer.domElement.width}×${runtime.renderer.domElement.height}`);

        const onPick = (event: Event) => {
            const detail = (event as CustomEvent<{ name: string }>).detail;
            probe.pass('Three 射线拾取命中', `object=${detail.name}`);
            useUiStore.setState({ picked: detail.name });
        };
        const onContextLost = () => {
            probe.pass('WebGL contextlost 被捕获', '已阻止默认行为并转发事件');
        };
        window.addEventListener('spike-b:three-pick', onPick);
        window.addEventListener('spike-b:context-lost', onContextLost);

        return () => {
            window.removeEventListener('spike-b:three-pick', onPick);
            window.removeEventListener('spike-b:context-lost', onContextLost);
            runtime.dispose();
            const left = container.querySelectorAll('canvas').length;
            if (left === 0) probe.pass('Three dispose 后 canvas 已移除', '0 个残留');
            else probe.fail('Three dispose 后 canvas 已移除', `${left} 个残留`);
        };
    }, []);

    return <div ref={containerRef} data-testid="three-host" className="absolute inset-0 overflow-hidden" />;
}
