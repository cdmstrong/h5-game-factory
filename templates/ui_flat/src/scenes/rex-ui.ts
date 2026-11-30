import Phaser from 'phaser';
import { TOKENS } from '../theme/tokens';

/**
 * RexUI 适配层。
 *
 * 存在的唯一理由：把 `docs/03-RexUI兼容性.md` 里的 10 个坑封在一处，
 * 页面只面对"左上角坐标 + 像素尺寸"的简单 API。
 *
 * 封掉的东西：
 *   1. 工厂方法绑定 this（`fn.call(add, config)`）
 *   2. 创建后补 `layout()`
 *   3. `origin: 0` 统一成左上角语义
 *   4. `tabPages` 的三段式 API（addPage + layout + swapPage）
 *   5. `scrollablePanel` 的 child 必须是 Sizer
 */

type RexAdd = Record<string, (config: Record<string, unknown>) => unknown>;
type RexScene = { rexUI?: { add?: RexAdd } };

export type Rect = { x: number; y: number; w: number; h: number };

export type ButtonOptions = Rect & {
    label: string;
    onClick: () => void;
    tone?: 'primary' | 'surface' | 'danger';
    fontSize?: number;
    enabled?: boolean;
};

export type TabItem = {
    key: string;
    label: string;
    page: Phaser.GameObjects.GameObject;
};

export class RexUi {
    constructor(private readonly scene: Phaser.Scene) {}

    /** RexUI 是否真的注入了（没有的话所有调用都会抛） */
    get available(): boolean {
        return typeof (this.scene as unknown as RexScene).rexUI?.add === 'object';
    }

    private add(): RexAdd {
        const add = (this.scene as unknown as RexScene).rexUI?.add;
        if (!add) {
            throw new Error('scene.rexUI 未注入：检查 plugins.scene 里 key 是否为 rexUI');
        }
        return add;
    }

    /**
     * 调工厂并补布局。`origin: 0` 是这里的默认值——
     * RexUI 原生默认 0.5，按中心点定位极易算错。
     */
    private make<T>(method: string, config: Record<string, unknown>): T {
        const add = this.add();
        const fn = add[method];
        if (typeof fn !== 'function') {
            throw new Error(`RexUI 没有 add.${method}`);
        }
        const obj = fn.call(add, { origin: 0, ...config }) as { layout?: () => unknown };
        obj.layout?.();
        return obj as T;
    }

    /**
     * 按钮：用 Phaser 原生 Text + interactive。
     *
     * 原因：Phaser 4 版 RexUI **没有 add.button**（见 docs/03 第 1 条）。
     * 对工厂来说，一个带圆角背景和点击反馈的按钮用原生对象反而更可控。
     */
    button(options: ButtonOptions): Phaser.GameObjects.Container {
        const { x, y, w, h, label, onClick, tone = 'primary', fontSize } = options;
        const enabled = options.enabled ?? true;

        const fill = !enabled
            ? TOKENS.color.surfaceAlt
            : tone === 'primary'
              ? TOKENS.color.primary
              : tone === 'danger'
                ? TOKENS.color.danger
                : TOKENS.color.surfaceAlt;

        const textColor = !enabled
            ? TOKENS.css.textMuted
            : tone === 'primary' || tone === 'danger'
              ? TOKENS.css.onPrimary
              : TOKENS.css.text;

        const bg = this.scene.add.graphics();
        bg.fillStyle(fill, 1);
        bg.fillRoundedRect(0, 0, w, h, 12);

        const text = this.scene.add
            .text(w / 2, h / 2, label, {
                fontFamily: TOKENS.font_family,
                fontSize: `${fontSize ?? TOKENS.font.button}px`,
                color: textColor,
            })
            .setOrigin(0.5);

        // 用一个透明 Rectangle 承接输入，**直接放进场景**（不塞进 Container）。
        //
        // 为什么不用 Container 自己的 hitArea（实测三轮）：
        //   1. Container 的 originX 是只读 0.5，x/y 是渲染中心；
        //      但 hitArea 的判定坐标系既不跟随 origin，也不接受负偏移 →
        //      "看着在按钮上、点不到"，或命中区整体偏半格。
        //   2. 把 zone 塞进 Container 后，`topOnly` 的层级比较还会
        //      被同容器内的其它子对象干扰，行为不稳定。
        //
        // 让一个 origin(0,0) 的 Rectangle 独立放在场景坐标 (x,y) 上，
        // 视觉用 Container 画、输入用 Rectangle 收，两者互不干扰。
        const hitZone = this.scene.add
            .rectangle(x, y, w, h, 0x000000, 0)
            .setOrigin(0, 0)
            .setName(`hit:${label}`);

        const container = this.scene.add.container(x + w / 2, y + h / 2, [bg, text]);
        container.setSize(w, h);
        // 子对象围绕容器中心绘制
        bg.setPosition(-w / 2, -h / 2);
        text.setPosition(0, 0);

        if (enabled) {
            hitZone.setInteractive({ useHandCursor: true });
            hitZone.on('pointerdown', () => container.setAlpha(0.82));
            hitZone.on('pointerout', () => container.setAlpha(1));
            hitZone.on('pointerup', () => {
                container.setAlpha(1);
                onClick();
            });
        } else {
            hitZone.destroy();
            container.setAlpha(0.6);
        }

        // 把 zone 挂在容器上：容器被 destroy 时，Phaser 会一并销毁它
        container.once('destroy', () => hitZone.destroy());
        container.setData('hitZone', hitZone);
        return container;
    }

    /** 卡片底座：圆角矩形 + 可选描边 */
    card(rect: Rect, options: { fill?: number; stroke?: number; radius?: number } = {}): Phaser.GameObjects.Graphics {
        const { x, y, w, h } = rect;
        const radius = options.radius ?? TOKENS.layout.cardRadius;
        const g = this.scene.add.graphics();
        g.fillStyle(options.fill ?? TOKENS.color.surface, 1);
        g.fillRoundedRect(x, y, w, h, radius);
        if (options.stroke !== undefined) {
            g.lineStyle(1, options.stroke, 1);
            g.strokeRoundedRect(x, y, w, h, radius);
        }
        return g;
    }

    /**
     * 标签页。把三段式 API（addPage → layout → swapPage）收成一个调用。
     */
    tabs(rect: Rect, items: readonly TabItem[], options: { initialKey?: string } = {}): {
        root: Phaser.GameObjects.GameObject;
        select: (key: string) => void;
        getActive: () => string;
    } {
        const root = this.make<{            width: number;
            height: number;
            addPage: (key: string, tab: Phaser.GameObjects.GameObject, page: Phaser.GameObjects.GameObject) => unknown;
            swapPage?: (key: string | number) => unknown;
            layout?: () => unknown;
        }>('tabPages', {
            x: rect.x,
            y: rect.y,
            width: rect.w,
            height: rect.h,
            background: this.scene.add
                .rectangle(0, 0, rect.w, rect.h, TOKENS.color.surface)
                .setOrigin(0),
            space: { item: 6, left: 6, right: 6, top: 6, bottom: 6 },
        });

        let active = options.initialKey ?? items[0]?.key ?? '';

        for (const item of items) {
            const isActive = item.key === active;
            const tab = this.scene.add
                .text(0, 0, item.label, {
                    fontFamily: TOKENS.font_family,
                    fontSize: `${TOKENS.font.body}px`,
                    color: isActive ? TOKENS.css.onPrimary : TOKENS.css.textDim,
                    backgroundColor: isActive ? '#4fb3e8' : '#1e2c3c',
                    padding: { left: 16, right: 16, top: 9, bottom: 9 },
                })
                .setOrigin(0);
            root.addPage(item.key, tab, item.page);
        }

        // addPage 之后必须再布局一次
        root.layout?.();
        root.swapPage?.(active);

        const select = (key: string): void => {
            if (key === active) return;
            active = key;
            root.swapPage?.(key);
        };

        return { root: root as unknown as Phaser.GameObjects.GameObject, select, getActive: () => active };
    }

    /**
     * 可滚动列表。
     *
     * `items` 由调用方给，这里负责建 Sizer 内容 + 面板。
     * 注意 child **必须**是 Sizer（见 docs/03 第 7 条）。
     */
    scrollList(
        rect: Rect,
        items: readonly Phaser.GameObjects.GameObject[],
        options: { itemSpace?: number; fill?: number } = {},
    ): Phaser.GameObjects.GameObject {
        const innerWidth = rect.w - 24;
        const content = this.make<{ add: (child: Phaser.GameObjects.GameObject, cfg?: Record<string, unknown>) => unknown; layout?: () => unknown }>(
            'sizer',
            {
                x: 0,
                y: 0,
                width: innerWidth,
                orientation: 'y',
                align: 'left',
                space: { item: options.itemSpace ?? 8, left: 12, right: 12, top: 10, bottom: 10 },
            },
        );
        for (const item of items) content.add(item, { align: 'left', expand: false });
        content.layout?.();

        const panel = this.make<Record<string, unknown>>('scrollablePanel', {
            x: rect.x,
            y: rect.y,
            width: rect.w,
            height: rect.h,
            background: this.scene.add
                .rectangle(0, 0, rect.w, rect.h, options.fill ?? TOKENS.color.surface)
                .setOrigin(0),
            panel: { child: content, mask: { padding: 1 } },
        });
        return panel as unknown as Phaser.GameObjects.GameObject;
    }

    /** 一行「左标签 + 右数值」 */
    statRow(y: number, x: number, width: number, label: string, value: string): Phaser.GameObjects.GameObject[] {
        const left = this.scene.add.text(x, y, label, {
            fontFamily: TOKENS.font_family,
            fontSize: `${TOKENS.font.body}px`,
            color: TOKENS.css.textDim,
        });
        const right = this.scene.add
            .text(x + width, y, value, {
                fontFamily: TOKENS.font_family,
                fontSize: `${TOKENS.font.body}px`,
                color: TOKENS.css.text,
            })
            .setOrigin(1, 0);
        return [left, right];
    }
}
