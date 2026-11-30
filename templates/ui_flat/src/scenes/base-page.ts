import Phaser from 'phaser';
import type { GameSnapshot, TycoonState } from '../game/domain/tycoon-state';
import type { GameRuntime } from '../framework/hgf/app/game-runtime';
import type { GameCommand } from '../framework/hgf/app/game-state';
import { TOKENS } from '../theme/tokens';
import { formatNumber } from '../framework/hgf/core/number-format';
import { t } from '../framework/hgf/core/i18n';

/**
 * 页面基类。
 *
 * 纪律（写进 AGENTS.md）：
 *   - 页面**不改状态**，只能 `runtime.dispatch(command)`
 *   - 页面**不算数值**，数字一律 `formatNumber()`
 *   - 页面**不写色值**，只读 `TOKENS`
 *   - 子类实现两个方法：`build()` 建一次，`refresh(snapshot)` 只改文字
 */
export abstract class BasePage {
    protected readonly scene: Phaser.Scene;
    protected readonly runtime: GameRuntime<TycoonState, GameSnapshot>;
    /** 页面内容的左上角与可用宽度（已扣掉边距） */
    protected readonly origin: { x: number; y: number; width: number };

    /** 页面挂载时要清理的对象（重进页面时整体销毁） */
    private readonly owned: Phaser.GameObjects.GameObject[] = [];

    constructor(
        scene: Phaser.Scene,
        runtime: GameRuntime<TycoonState, GameSnapshot>,
        origin: { x: number; y: number; width: number },
    ) {
        this.scene = scene;
        this.runtime = runtime;
        this.origin = origin;
    }

    /** 页面标题，显示在内容区顶部 */
    abstract readonly title: string;

    /** 只调用一次 */
    abstract build(): void;

    /** 每次状态变化时调用；**只改文字，不重建对象** */
    abstract refresh(snapshot: GameSnapshot): void;

    /** 注册一个由基类托管的显示对象 */
    protected own<T extends Phaser.GameObjects.GameObject>(obj: T): T {
        this.owned.push(obj);
        return obj;
    }

    protected dispatch(command: GameCommand): void {
        this.runtime.dispatch(command);
    }

    /** 统一的文字样式 */
    protected text(
        x: number,
        y: number,
        content: string,
        size: keyof typeof TOKENS.font = 'body',
        color: string = TOKENS.css.text,
    ): Phaser.GameObjects.Text {
        return this.own(
            this.scene.add.text(x, y, content, {
                fontFamily: TOKENS.font_family,
                fontSize: `${TOKENS.font[size]}px`,
                color,
            }),
        );
    }

    protected card(x: number, y: number, w: number, h: number, fill: number = TOKENS.color.surface): Phaser.GameObjects.Graphics {
        const g = this.scene.add.graphics();
        g.fillStyle(fill, 1);
        g.fillRoundedRect(x, y, w, h, TOKENS.layout.cardRadius);
        return this.own(g);
    }

    /** 供 refresh 里做"数字格式化"用，禁止页面自己拼万/亿 */
    protected fmt(value: number): string {
        return formatNumber(value);
    }

    protected tr(text: string): string {
        return t(text);
    }

    destroy(): void {
        for (const obj of this.owned) obj.destroy();
        this.owned.length = 0;
    }
}
