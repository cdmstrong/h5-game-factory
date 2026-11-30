import {
    extendDict, getLocale, setLocale, t, tFormat,
    type Locale,
} from '../framework/hgf/core/i18n';
import {
    formatNumber as hgfFormatNumber,
    formatRate as hgfFormatRate,
    formatDuration as hgfFormatDuration,
} from '../framework/hgf/core/number-format';
import { EN_DICT } from './i18n-dict';

const LOCALE_KEY = 'hgf:locale';

/** 在 React 之外或 Phaser 启动前调用一次。 */
export function initI18n(): void {
    extendDict('en', EN_DICT);
    const saved = localStorage.getItem(LOCALE_KEY);
    if (saved === 'zh' || saved === 'en') setLocale(saved);
}

export function changeLocale(locale: Locale): void {
    setLocale(locale);
    localStorage.setItem(LOCALE_KEY, locale);
}

export function currentLocale(): Locale {
    return getLocale();
}

export function tr(text: string): string {
    return t(text);
}

export function trFormat(template: string, ...args: (string | number)[]): string {
    return tFormat(template, getLocale(), ...args);
}

export function fmt(value: number): string {
    return hgfFormatNumber(value, getLocale());
}

export function fmtRate(value: number): string {
    return hgfFormatRate(value, getLocale());
}

export function fmtDuration(seconds: number): string {
    return hgfFormatDuration(seconds, getLocale());
}
