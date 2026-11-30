import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { probe } from './probe/registry';
import './index.css';

/**
 * StrictMode 是这次要验证的重点：
 * React 19 在开发模式下会 mount → unmount → mount，
 * 如果引擎宿主组件没有正确 cleanup，就会出现两个 canvas / 两个 rAF / 泄漏的 WebGL 上下文。
 *
 * 用 `?nostrict` 关闭，便于对比。
 */
const useStrict = !new URLSearchParams(location.search).has('nostrict');
const root = document.getElementById('root');
if (!root) throw new Error('#root 不存在');

createRoot(root).render(
    useStrict ? (
        <StrictMode>
            <App />
        </StrictMode>
    ) : (
        <App />
    ),
);

probe.pass('React 根挂载', `StrictMode=${useStrict ? 'on' : 'off'} · React 19`);

/**
 * 字体检测的三个坑（Spike B 实测）：
 *   1. `document.fonts.ready` 不会主动加载**未被使用**的 @font-face，
 *      没渲染过中文时状态一直是 unloaded
 *   2. `fonts.check()` 首次调用会触发加载，但同步返回 false
 *   3. 必须先 `fonts.load()` 等它 resolve，再 check
 *
 * 工厂里这条要写进 `font-check`：不能只信 `fonts.ready`。
 */
void (async () => {
    probe.run('中文字体加载', () => {
        // 同步阶段只能记录初始状态，真正的判定在下面的 await 之后
        const faces = [...document.fonts].map((f) => `${f.family}/${f.weight}/${f.status}`);
        return `初始 faces=${faces.join(', ')}`;
    });

    try {
        await document.fonts.load('700 16px "Noto Sans SC"', '永测中文');
        await document.fonts.load('400 16px "Noto Sans SC"', '永测中文');
        await document.fonts.ready;
        probe.run('中文字体可用（load 之后）', () => {
            const ok = document.fonts.check('700 16px "Noto Sans SC"', '永测中文');
            const faces = [...document.fonts].map((f) => `${f.family}/${f.weight}/${f.status}`);
            if (!ok) throw new Error(`check=false；faces=${faces.join(', ')}`);
            return faces.join(' · ');
        });
    } catch (error) {
        probe.fail('中文字体可用（load 之后）', error instanceof Error ? error.message : String(error));
    }
})();
