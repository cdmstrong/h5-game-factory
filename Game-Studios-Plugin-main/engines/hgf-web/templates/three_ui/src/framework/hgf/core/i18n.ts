/**
 * 多语言：**键就是中文原文**。
 *
 * 这条约定是从 gf-factory 继承的，好处是：
 *   - 页面里写 `'经营'` 就能翻，不用先起 key 名
 *   - 漏翻时降级显示中文，而不是把 `shop.title` 这种 key 暴露给玩家
 *
 * 纪律：
 *   - 页面写中文原文，不写 `t('shop.title')`
 *   - 动态串先翻模板再插值：`t('库存 %s 份') % n`，不要翻拼接后的结果
 */

export type Locale = 'zh' | 'en';

export type Dict = Record<string, string>;

/** 内置字典：键为中文原文 */
const DICTS: Record<Locale, Dict> = {
    zh: {},
    en: {
        经营: 'Business',
        生产: 'Produce',
        升级: 'Upgrade',
        解锁: 'Unlock',
        设置: 'Settings',
        金币: 'Coins',
        库存: 'Stock',
        等级: 'Level',
        售价: 'Price',
        产量: 'Output',
        已售: 'Sold',
        进货: 'Buy Stock',
        卖出: 'Sell',
        全部卖出: 'Sell All',
        一键生产: 'Produce All',
        离线收益: 'Offline Earnings',
        已保存: 'Saved',
        重置: 'Reset',
        音效: 'Sound',
        音乐: 'Music',
        语言: 'Language',
        中文: 'Chinese',
        英文: 'English',
        '库存 %s 份': '%s in stock',
        '当前等级 %s': 'Level %s',
        '升级需要 %s 金币': 'Upgrade costs %s coins',
        '售出 %s 份，获得 %s 金币': 'Sold %s for %s coins',
        '生产了 %s 份': 'Produced %s',
        '离线 %s，获得 %s 金币': 'Away %s, earned %s coins',
    },
};

let current: Locale = 'zh';

export function setLocale(locale: Locale): void {
    current = locale;
}

export function getLocale(): Locale {
    return current;
}

export function availableLocales(): readonly Locale[] {
    return ['zh', 'en'] as const;
}

/**
 * 翻译一条文案。
 * 查不到时**原样返回中文**，不返回 key、不返回空串。
 */
export function t(text: string, locale: Locale = current): string {
    if (locale === 'zh') return text;
    return DICTS[locale][text] ?? text;
}

/**
 * 带插值的翻译：先翻模板，再填占位符。
 *
 * @example tFormat('库存 %s 份', 'en', 12) // "12 in stock"
 */
export function tFormat(template: string, locale: Locale, ...args: (string | number)[]): string {
    const translated = t(template, locale);
    let index = 0;
    return translated.replace(/%s/g, () => String(args[index++] ?? ''));
}

/** 给测试与工具用：把额外字典合并进来（不改动内置表）。 */
export function extendDict(locale: Locale, extra: Dict): void {
    Object.assign(DICTS[locale], extra);
}

/** 检查某语言下哪些文案没翻（用于构建期与测试）。 */
export function findUntranslated(texts: readonly string[], locale: Locale): string[] {
    if (locale === 'zh') return [];
    return texts.filter((text) => {
        // 含中文且字典里没有 → 没翻
        const hasChinese = /[一-龥]/.test(text);
        return hasChinese && !(text in DICTS[locale]);
    });
}
