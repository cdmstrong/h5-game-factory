/**
 * 扁平皮 token · `ui_flat` 的唯一样式来源。
 *
 * 纪律：页面不写死色值/字号，只从这里取。
 * 换皮 = 改这个文件。
 */

export const TOKENS = {
    /** 设计分辨率 */
    design: { width: 720, height: 1280 },
    /** 安全边距 */
    page: { margin: 24, gap: 12 },
    /** 顶栏与底栏高度 */
    layout: { headerH: 168, navH: 112, cardRadius: 16 },
    /** 字号 */
    font: {
        title: 34,
        subtitle: 20,
        heading: 24,
        body: 20,
        caption: 16,
        stat: 28,
        button: 20,
    },
    /** 颜色 */
    color: {
        bg: 0x0e1621,
        surface: 0x17222f,
        surfaceAlt: 0x1e2c3c,
        border: 0x2b3d52,
        primary: 0x4fb3e8,
        onPrimary: 0x06121b,
        success: 0x5fd08a,
        warning: 0xf0b44a,
        danger: 0xf2686a,
        text: 0xe7eef8,
        textDim: 0x8fa3bb,
        textMuted: 0x5f7186,
    },
    /** CSS 字符串版（Phaser Text 要字符串） */
    css: {
        text: '#e7eef8',
        textDim: '#8fa3bb',
        textMuted: '#5f7186',
        primary: '#4fb3e8',
        onPrimary: '#06121b',
        success: '#5fd08a',
        warning: '#f0b44a',
        danger: '#f2686a',
    },
    font_family: '"Noto Sans SC", system-ui, sans-serif',
} as const;

export type Tokens = typeof TOKENS;
