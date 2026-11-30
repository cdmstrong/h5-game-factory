import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { createGame } from './app/game';
import { HighwayView } from './ui/HighwayView';
import { RuntimeProvider, toRuntimeHandle } from './framework/hgf/ui-react/hooks';

/**
 * 入口。
 *
 * 关键顺序：
 *   1. **先**在 React 之外建 game（runtime + store 绑定）
 *   2. 再 render，把 runtime 通过 Context 传下去
 *   3. render 之后启动主循环与读档
 *
 * 如果先在组件里建，StrictMode 双挂载会建出两个 runtime，
 * 表现为"点了没反应"或"数据跳来跳去"。
 */
const game = createGame();
const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root 不存在');

function Root() {
    useEffect(() => {
        let rafId = 0;
        let last = performance.now();

        // 主循环：只驱动领域 tick，渲染由 Three 自己的 rAF 负责
        const loop = (now: number): void => {
            const delta = now - last;
            last = now;
            game.runtime.tickFrame(delta);
            rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);

        void game.startSession();

        // 卸载时**只停会话副作用**，不解绑 store：
        // StrictMode 会 mount → unmount → mount，解绑后第二次挂载收不到更新。
        const onUnload = (): void => game.flush();
        window.addEventListener('pagehide', onUnload);
        window.addEventListener('beforeunload', onUnload);

        return () => {
            cancelAnimationFrame(rafId);
            window.removeEventListener('pagehide', onUnload);
            window.removeEventListener('beforeunload', onUnload);
            game.stopSession();
        };
    }, []);

    return (
        <RuntimeProvider value={toRuntimeHandle(game.runtime)}>
            <HighwayView runtime={game.runtime} binding={game.binding} />
        </RuntimeProvider>
    );
}

/**
 * StrictMode 保留：它是免费的泄漏检测器。
 * 前提是 game 在模块级创建（只建一次），组件里只做订阅与清理。
 */
createRoot(rootEl).render(
    <StrictMode>
        <Root />
    </StrictMode>,
);

void document.fonts.ready.then(() => {
    const ok = document.fonts.check('16px "Noto Sans SC"');
    (window as unknown as { __FONTS_OK__?: boolean }).__FONTS_OK__ = ok;
});
