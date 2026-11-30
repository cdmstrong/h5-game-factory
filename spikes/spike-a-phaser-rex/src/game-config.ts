/**
 * 设计分辨率与字体名。
 *
 * 工厂里这些会进 `game-config.ts`，Spike 阶段先集中在一个文件，
 * 避免场景和启动器互相 import 形成环。
 */
export const DESIGN_WIDTH = 720;
export const DESIGN_HEIGHT = 1280;

export const FONT_FAMILY = '"Noto Sans SC", system-ui, sans-serif';

export const FONT_SIZE = {
    title: 30,
    subtitle: 18,
    body: 18,
    button: 20,
    dialog: 22,
} as const;

export const COLORS = {
    bg: 0x10141c,
    panel: 0x1b2230,
    card: 0x243044,
    line: 0x33415a,
    accent: 0x54c2f0,
    white: 0xffffff,
} as const;

export const TEXT_COLORS = {
    text: '#e7eef8',
    dim: '#9fb0c7',
    onAccent: '#0b1017',
    accent: '#54c2f0',
    good: '#63d68b',
    bad: '#f2686a',
} as const;
