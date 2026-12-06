import Phaser from 'phaser';
import type { GameSnapshot, TycoonState } from '../game/domain/tycoon-state';
import type { GameRuntime } from '../framework/hgf/app/game-runtime';
import type { BasePage } from './base-page';
import { TOKENS } from '../theme/tokens';
import { formatNumber } from '../framework/hgf/core/number-format';

/**
 * 主壳：顶栏 + 内容区 + 底部导航。
 *
 * 只做三件事：
 *   1. 摆放页面（切换时销毁旧页、构建新页）
 *   2. 顶栏读数（金币 / 等级 / 天数）
 *   3. 订阅 runtime 的变更事件刷新界面
 *
 * **不包含任何玩法规则**。
 */
export class GameShell {
    private readonly scene: Phaser.Scene;
    private readonly runtime: GameRuntime<TycoonState, GameSnapshot>;
    private readonly pages: BasePage[] = [];

    private currentIndex = -1;
    private currentPage: BasePage | null = null;

    private coinsText!: Phaser.GameObjects.Text;
    private levelText!: Phaser.GameObjects.Text;
    private dayText!: Phaser.GameObjects.Text;
    private navButtons: Phaser.GameObjects.Container[] = [];
    private unsubscribe: (() => void) | null = null;

    constructor(scene: Phaser.Scene, runtime: GameRuntime<TycoonState, GameSnapshot>) {
        this.scene = scene;
        this.runtime = runtime;
    }

    /** 页面内容区的几何信息 */
    addPage(page: BasePage): void {
        this.pages.push(page);
    }

    mount(): void {
        this.drawBackground();
        this.drawHeader();
        this.drawNav();

        if (this.pages.length === 0) throw new Error('至少要加一个页面');
        this.select(0);

        this.unsubscribe = this.runtime.events.on('changed', () => {
            this.refresh();
        });
        // 命令产生的提示走 runtime 的 message 事件，由场景决定怎么展示
        this.refresh();
    }

    unmount(): void {
        this.unsubscribe?.();
        this.unsubscribe = null;
        this.currentPage?.destroy();
        this.currentPage = null;
        for (const button of this.navButtons) button.destroy();
        this.navButtons = [];
    }

    /** 供 smoke 断言用 */
    get pageCount(): number {
        return this.pages.length;
    }

    get activeIndex(): number {
        return this.currentIndex;
    }

    get activeTitle(): string {
        return this.pages[this.currentIndex]?.title ?? '';
    }

    select(index: number): void {
        if (index < 0 || index >= this.pages.length) return;
        if (index === this.currentIndex) return;

        this.currentPage?.destroy();
        this.currentIndex = index;
        const page = this.pages[index];
        page.build();
        this.currentPage = page;
        page.refresh(this.runtime.getSnapshot());
        this.paintNav();
    }

    /** 语言切换后重建当前页，让 t()/fmt() 重新取值。 */
    rebuildCurrent(): void {
        const index = this.currentIndex;
        if (index < 0) return;
        this.currentIndex = -1;
        this.select(index);
    }

    refresh(): void {
        const snapshot = this.runtime.getSnapshot();
        this.coinsText.setText(formatNumber(snapshot.coins));
        this.levelText.setText(`Lv.${snapshot.level}`);
        this.dayText.setText(`第 ${snapshot.day} 天`);
        this.currentPage?.refresh(snapshot);
    }

    private drawBackground(): void {
        const { width, height } = TOKENS.design;
        const g = this.scene.add.graphics();
        g.fillStyle(TOKENS.color.bg, 1);
        g.fillRect(0, 0, width, height);
    }

    private drawHeader(): void {
        const { width } = TOKENS.design;
        const h = TOKENS.layout.headerH;

        const g = this.scene.add.graphics();
        g.fillStyle(TOKENS.color.surface, 1);
        g.fillRect(0, 0, width, h);
        g.fillStyle(TOKENS.color.primary, 1);
        g.fillRect(0, h - 2, width, 2);

        this.scene.add.text(TOKENS.page.margin, 26, '我的小店', {
            fontFamily: TOKENS.font_family,
            fontSize: `${TOKENS.font.title}px`,
            color: TOKENS.css.text,
        });

        // 三格读数
        const statY = 92;
        const cellWidth = (width - TOKENS.page.margin * 2) / 3;
        const labels = ['金币', '等级', '天数'];
        const colors = [TOKENS.css.primary, TOKENS.css.text, TOKENS.css.textDim];

        labels.forEach((label, i) => {
            const x = TOKENS.page.margin + cellWidth * i;
            this.scene.add.text(x, statY - 22, label, {
                fontFamily: TOKENS.font_family,
                fontSize: `${TOKENS.font.caption}px`,
                color: TOKENS.css.textMuted,
            });
        });

        this.coinsText = this.scene.add.text(TOKENS.page.margin, statY, '0', {
            fontFamily: TOKENS.font_family,
            fontSize: `${TOKENS.font.stat}px`,
            color: colors[0],
        });
        this.levelText = this.scene.add.text(TOKENS.page.margin + cellWidth, statY, 'Lv.1', {
            fontFamily: TOKENS.font_family,
            fontSize: `${TOKENS.font.stat}px`,
            color: colors[1],
        });
        this.dayText = this.scene.add.text(TOKENS.page.margin + cellWidth * 2, statY, '第 1 天', {
            fontFamily: TOKENS.font_family,
            fontSize: `${TOKENS.font.stat}px`,
            color: colors[2],
        });
    }

    private drawNav(): void {
        const { width, height } = TOKENS.design;
        const navY = height - TOKENS.layout.navH;

        const g = this.scene.add.graphics();
        g.fillStyle(TOKENS.color.surface, 1);
        g.fillRect(0, navY, width, TOKENS.layout.navH);
        g.fillStyle(TOKENS.color.border, 1);
        g.fillRect(0, navY, width, 1);

        const cellWidth = width / this.pages.length;
        const cellH = TOKENS.layout.navH;

        this.pages.forEach((page, index) => {
            const cellX = cellWidth * index;
            // 与 RexUi.button 同一套坐标约定：容器 x/y = 左上角，
            // 输入交给一个铺满格子的透明 Rectangle（Container 的 hitArea 不可靠）。
            const container = this.scene.add.container(cellX, navY);

            const hitZone = this.scene.add
                .rectangle(0, 0, cellWidth, cellH, 0x000000, 0)
                .setOrigin(0, 0)
                .setName(`nav:${page.title}`);

            const bg = this.scene.add.graphics();
            const label = this.scene.add
                .text(cellWidth / 2, cellH / 2, page.title, {
                    fontFamily: TOKENS.font_family,
                    fontSize: `${TOKENS.font.body}px`,
                    color: TOKENS.css.textDim,
                })
                .setOrigin(0.5);

            container.add([hitZone, bg, label]);
            container.setSize(cellWidth, cellH);

            hitZone.setInteractive({ useHandCursor: true });
            // 用 setData 传下标，不依赖闭包捕获的 index
            hitZone.setData('index', index);
            hitZone.on('pointerup', () => this.select(hitZone.getData('index') as number));

            // 记录绘制信息供 paintNav 用
            container.setData('bg', bg);
            container.setData('label', label);
            container.setData('width', cellWidth);
            container.setData('height', cellH);

            this.navButtons.push(container);
        });

        this.paintNav();
    }

    private paintNav(): void {
        this.navButtons.forEach((container, index) => {
            const bg = container.getData('bg') as Phaser.GameObjects.Graphics;
            const label = container.getData('label') as Phaser.GameObjects.Text;
            const w = container.getData('width') as number;
            const h = container.getData('height') as number;
            const active = index === this.currentIndex;

            bg.clear();
            if (active) {
                // 容器 x/y 是左上角，bg 从 (0,0) 画起
                bg.fillStyle(TOKENS.color.primary, 0.14);
                bg.fillRect(0, 0, w, h);
                bg.fillStyle(TOKENS.color.primary, 1);
                bg.fillRect(0, 0, w, 4);
            }
            label.setColor(active ? TOKENS.css.primary : TOKENS.css.textDim);
        });
    }
}
