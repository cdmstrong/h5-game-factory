import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { createGame } from './app/game';
import { MayorView, GameOverOverlay, ToastHost } from './ui/MayorView';

/**
 * 入口：单例在 React 之外创建（StrictMode 双挂载只建一次），
 * 组件 cleanup 只 stopSession，不 destroy。
 */
const game = createGame();
const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root 不存在');

function Root() {
    useEffect(() => {
        let rafId = 0;
        let last = performance.now();

        const loop = (now: number): void => {
            game.runtime.tickFrame(now - last);
            last = now;
            rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);

        void game.startSession();

        const flush = (): void => game.flush();
        window.addEventListener('pagehide', flush);
        window.addEventListener('beforeunload', flush);

        return () => {
            cancelAnimationFrame(rafId);
            window.removeEventListener('pagehide', flush);
            window.removeEventListener('beforeunload', flush);
            game.stopSession();
        };
    }, []);

    return (
        <>
            <MayorView game={game} />
            <ToastHost game={game} />
            <GameOverOverlay game={game} />
        </>
    );
}

(window as unknown as { __PROBE__?: unknown }).__PROBE__ = game;

createRoot(rootEl).render(
    <StrictMode>
        <Root />
    </StrictMode>,
);

void document.fonts.ready.then(() => {
    const ok = document.fonts.check('16px "Noto Sans SC"');
    (window as unknown as { __FONTS_OK__?: boolean }).__FONTS_OK__ = ok;
});
