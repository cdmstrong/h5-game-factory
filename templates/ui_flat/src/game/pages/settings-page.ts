import { TOKENS } from '../../theme/tokens';
import { BasePage } from '../../scenes/base-page';
import { RexUi } from '../../scenes/rex-ui';
import type { GameSnapshot } from '../domain/tycoon-state';

/** 设置页：语言、音量、重置 */
export class SettingsPage extends BasePage {
    readonly title = '设置';

    private rex!: RexUi;
    private localeLabel!: Phaser.GameObjects.Text;
    private soundLabel!: Phaser.GameObjects.Text;

    build(): void {
        this.rex = new RexUi(this.scene);
        const { x, y, width } = this.origin;

        this.card(x, y, width, 88);
        this.text(x + 20, y + 30, this.tr('语言'), 'body');
        this.localeLabel = this.text(x + width - 20, y + 30, '中文', 'body', TOKENS.css.primary).setOrigin(1, 0);

        this.card(x, y + 104, width, 88);
        this.text(x + 20, y + 134, this.tr('音效'), 'body');
        this.soundLabel = this.text(x + width - 20, y + 134, '开', 'body', TOKENS.css.success).setOrigin(1, 0);

        // 重置：破坏性操作，单独放底部
        const resetButton = this.rex.button({
            x: x + 20,
            y: y + 232,
            w: width - 40,
            h: 56,
            label: this.tr('重置'),
            tone: 'danger',
            onClick: () => {
                window.dispatchEvent(new CustomEvent('ui-flat:reset-requested'));
            },
        });
        this.own(resetButton);

        this.text(x + 20, y + 312, '模板演示：语言与音效目前只有展示，接线在平台层', 'caption', TOKENS.css.textMuted);
    }

    refresh(_snapshot: GameSnapshot): void {
        // 设置页的数据不在游戏状态里（音量/语言属于 settings，不是存档）
        this.localeLabel.setText(this.tr('中文'));
        this.soundLabel.setText('开');
    }
}
