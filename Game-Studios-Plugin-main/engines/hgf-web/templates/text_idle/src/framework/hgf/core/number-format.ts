/**
 * 数字格式化：中文「万/亿」与英文「K/M/B」双口径。
 *
 * 纪律：页面里不许自己 `value.toFixed(1) + '万'`。
 * 所有要给人看的数字都从这里出，方便统一口径与单测。
 *
 * 迁移自 gf-factory 的 `GFNumbers`，行为对齐：
 *   - 小于 10000 直接显示整数
 *   - 超过后按 万 / 亿 递进
 *   - 小数最多两位，去掉尾随 0
 *   - rate() 用于每秒/每分钟速率，额外去尾零并保留一位小数
 */

export type NumberLocale = 'zh' | 'en';

const ZH_UNITS = [
    { value: 1e8, suffix: '亿' },
    { value: 1e4, suffix: '万' },
] as const;

const EN_UNITS = [
    { value: 1e9, suffix: 'B' },
    { value: 1e6, suffix: 'M' },
    { value: 1e3, suffix: 'K' },
] as const;

/** 去掉小数尾随 0：1.50 → 1.5，2.00 → 2 */
export function trimFloat(value: number, digits = 2): string {
    const fixed = value.toFixed(digits);
    return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

/**
 * 格式化一个数量。
 * @param value 原始值
 * @param locale 口径；默认中文
 */
export function formatNumber(value: number, locale: NumberLocale = 'zh'): string {
    if (!Number.isFinite(value)) return '—';

    const negative = value < 0;
    const abs = Math.abs(value);
    const units = locale === 'zh' ? ZH_UNITS : EN_UNITS;

    let out: string;
    const unit = units.find((u) => abs >= u.value);
    if (!unit) {
        out = String(Math.round(abs));
    } else {
        const scaled = abs / unit.value;
        // 万位以上保留一位小数更符合阅读习惯；亿位同理
        out = `${trimFloat(scaled, 1)}${unit.suffix}`;
    }

    return negative ? `-${out}` : out;
}

/**
 * 格式化速率（每秒产出）。
 * 与 formatNumber 的区别：小数值需要保留，不能四舍五入成 0。
 */
export function formatRate(value: number, locale: NumberLocale = 'zh'): string {
    if (!Number.isFinite(value)) return '—';

    const abs = Math.abs(value);
    // 速率很少超过一万，直接走小数路径
    if (abs >= 1e4 && locale === 'zh') return `${trimFloat(abs / 1e4, 1)}万`;
    if (abs >= 1e3 && locale === 'en') return `${trimFloat(abs / 1e3, 1)}K`;

    if (abs >= 100) return String(Math.round(value));
    if (abs >= 10) return trimFloat(value, 1);
    return trimFloat(value, 2);
}

/** 百分比：0.256 → 25.6% */
export function formatPercent(ratio: number, digits = 1): string {
    if (!Number.isFinite(ratio)) return '—';
    return `${trimFloat(ratio * 100, digits)}%`;
}

/** 时长：把秒转成「1天 2小时」这种，用于离线结算文案。 */
export function formatDuration(seconds: number, locale: NumberLocale = 'zh'): string {
    if (!Number.isFinite(seconds) || seconds < 0) return '—';

    const total = Math.floor(seconds);
    const day = Math.floor(total / 86400);
    const hour = Math.floor((total % 86400) / 3600);
    const minute = Math.floor((total % 3600) / 60);

    const parts: string[] = [];
    if (day > 0) parts.push(locale === 'zh' ? `${day}天` : `${day}d`);
    if (hour > 0) parts.push(locale === 'zh' ? `${hour}小时` : `${hour}h`);
    if (parts.length === 0) parts.push(locale === 'zh' ? `${Math.max(1, minute)}分钟` : `${Math.max(1, minute)}m`);
    return parts.join(' ');
}
