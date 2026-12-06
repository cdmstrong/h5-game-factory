import type { Dict } from '../framework/hgf/core/i18n';

/**
 * 英文词条：键是中文原文。
 *
 * 新玩法文案先在 UI 里写中文，再把对应英文补到这里。
 * 漏翻时 i18n.t() 会原样返回中文，不会暴露 key。
 */
export const EN_DICT: Dict = {
    设置: 'Settings',
    语言: 'Language',
    切换语言: 'Switch Language',
    中文: 'Chinese',
    英文: 'English',
    金币: 'Coins',
    库存: 'Stock',
    等级: 'Level',
    售价: 'Price',
    产量: 'Output',
    升级: 'Upgrade',
    重置: 'Reset',
    取消: 'Cancel',
    确认: 'Confirm',
    已保存: 'Saved',
    音效: 'Sound',
    音乐: 'Music',
};
