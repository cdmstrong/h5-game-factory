import { useEffect, useState } from 'react';
import { changeLocale, currentLocale } from '../game/i18n';

/**
 * 语言切换按钮。
 *
 * 只负责切 locale 并广播事件；各视图监听事件后 force update，
 * 重新读取 tr()/fmt() 的结果。
 */
export function LocaleToggle() {
    const [, force] = useState(0);

    useEffect(() => {
        const onChange = (): void => force((n) => n + 1);
        window.addEventListener('hgf:locale-changed', onChange);
        return () => window.removeEventListener('hgf:locale-changed', onChange);
    }, []);

    const locale = currentLocale();
    return (
        <button
            data-testid="locale-toggle"
            aria-label="Toggle language"
            onClick={() => {
                changeLocale(locale === 'zh' ? 'en' : 'zh');
                window.dispatchEvent(new CustomEvent('hgf:locale-changed'));
            }}
            className="pointer-events-auto rounded-lg border border-current/30 bg-black/30 px-2 py-1 text-[11px] font-bold"
        >
            {locale === 'zh' ? 'EN' : '中'}
        </button>
    );
}
