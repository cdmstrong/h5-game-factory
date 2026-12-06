import { TOKENS } from '../../theme/tokens';
import { BasePage } from '../../scenes/base-page';
import { RexUi } from '../../scenes/rex-ui';
import type { GameSnapshot } from '../domain/tycoon-state';
import { findUpgrade, MAX_LEVEL } from '../data/game-data';

/** 升级页：展示当前等级、下一级收益、升级按钮 */
export class UpgradePage extends BasePage {
    readonly title = '升级';

    private rex!: RexUi;
    private levelText!: Phaser.GameObjects.Text;
    private effectText!: Phaser.GameObjects.Text;
    private costText!: Phaser.GameObjects.Text;
    private upgradeButton!: Phaser.GameObjects.Container;

    build(): void {
        this.rex = new RexUi(this.scene);
        const { x, y, width } = this.origin;

        this.card(x, y, width, 200);
        this.text(x + 20, y + 18, '当前等级', 'caption', TOKENS.css.textDim);
        this.levelText = this.text(x + 20, y + 44, 'Lv.1', 'title', TOKENS.css.primary);
        this.effectText = this.text(x + 20, y + 104, '', 'body', TOKENS.css.text);
        this.text(x + 20, y + 144, '升级会同时提高售价与产量', 'caption', TOKENS.css.textMuted);

        this.card(x, y + 216, width, 210, TOKENS.color.surfaceAlt);
        this.text(x + 20, y + 236, '下一级', 'caption', TOKENS.css.textDim);
        this.costText = this.text(x + 20, y + 266, '', 'body', TOKENS.css.text);

        this.upgradeButton = this.rex.button({
            x: x + 20,
            y: y + 216 + 210 - 20 - 56,
            w: width - 40,
            h: 56,
            label: this.tr('升级'),
            onClick: () => this.dispatch({ type: 'upgrade' }),
        });
        this.own(this.upgradeButton);
    }

    refresh(snapshot: GameSnapshot): void {
        this.levelText.setText(`Lv.${snapshot.level}`);

        const state = this.runtime.getState();
        this.effectText.setText(`售价 ×${state.priceMultiplier.toFixed(2)} · 产量 ×${state.outputMultiplier.toFixed(2)}`);

        if (snapshot.level >= MAX_LEVEL) {
            this.costText.setText('已达最高等级');
            this.upgradeButton.setAlpha(0.45);
            return;
        }

        const next = findUpgrade(snapshot.level);
        if (!next) {
            this.costText.setText('缺少升级配置');
            return;
        }

        this.costText.setText(`花费 ${this.fmt(next.cost)} 金币\n售价 ×${next.priceMultiplier} · 产量 ×${next.outputMultiplier}`);
        this.costText.setLineSpacing(8);
        const affordable = snapshot.coins >= next.cost;
        this.upgradeButton.setAlpha(affordable ? 1 : 0.45);
    }
}
