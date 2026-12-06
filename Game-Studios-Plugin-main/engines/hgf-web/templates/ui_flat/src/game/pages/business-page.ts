import Phaser from 'phaser';
import type { GameSnapshot } from '../domain/tycoon-state';
import { TOKENS } from '../../theme/tokens';
import { BasePage } from '../../scenes/base-page';
import { RexUi } from '../../scenes/rex-ui';
import { formatRate } from '../../framework/hgf/core/number-format';

/**
 * 经营页：一张总览卡 + 每个商品的买入/卖出。
 *
 * 这是模板里**唯一有完整交互的页面**，加新页照抄这个结构：
 *   build() 建结构 → refresh() 改文字 → dispatch() 改状态
 */
export class BusinessPage extends BasePage {
    readonly title = '经营';

    private rex!: RexUi;
    private summaryValue!: Phaser.GameObjects.Text;
    private rateValue!: Phaser.GameObjects.Text;
    private productRows = new Map<
        string,
        {
            name: Phaser.GameObjects.Text;
            stock: Phaser.GameObjects.Text;
            price: Phaser.GameObjects.Text;
            buyButton: Phaser.GameObjects.Container;
            sellButton: Phaser.GameObjects.Container;
        }
    >();

    build(): void {
        this.rex = new RexUi(this.scene);
        const { x, y, width } = this.origin;

        // —— 总览卡
        this.card(x, y, width, 132);
        this.text(x + 20, y + 18, this.tr('金币'), 'caption', TOKENS.css.textDim);
        this.summaryValue = this.text(x + 20, y + 44, '0', 'title', TOKENS.css.primary);

        this.text(x + width - 20, y + 18, '每秒收入', 'caption', TOKENS.css.textDim).setOrigin(1, 0);
        this.rateValue = this.text(x + width - 20, y + 52, '0', 'stat', TOKENS.css.success).setOrigin(1, 0);

        // —— 商品列表
        let rowY = y + 152;
        const snapshot = this.runtime.getSnapshot();

        for (const product of snapshot.products) {
            const rowH = 132;
            this.card(x, rowY, width, rowH, TOKENS.color.surfaceAlt);

            const name = this.text(x + 20, rowY + 16, product.name, 'heading');
            const stock = this.text(x + 20, rowY + 52, '', 'body', TOKENS.css.textDim);
            const price = this.text(x + 20, rowY + 82, '', 'caption', TOKENS.css.textMuted);

            // 按钮区：右下角两个
            const buttonW = 118;
            const buttonH = 48;
            const gap = 10;
            const buyX = x + width - 20 - buttonW;
            const sellX = buyX - gap - buttonW;
            const buttonY = rowY + rowH - 20 - buttonH;

            const buyButton = this.rex.button({
                x: buyX,
                y: buttonY,
                w: buttonW,
                h: buttonH,
                label: this.tr('进货'),
                onClick: () => this.dispatch({ type: 'buy', payload: { id: product.id, amount: 5 } }),
            });
            const sellButton = this.rex.button({
                x: sellX,
                y: buttonY,
                w: buttonW,
                h: buttonH,
                label: this.tr('全部卖出'),
                tone: 'surface',
                onClick: () => this.dispatch({ type: 'sellAll', payload: { id: product.id } }),
            });

            this.own(buyButton);
            this.own(sellButton);

            this.productRows.set(product.id, { name, stock, price, buyButton, sellButton });
            rowY += rowH + TOKENS.page.gap;
        }
    }

    refresh(snapshot: GameSnapshot): void {
        const { x, y, width } = this.origin;
        void x;
        void y;
        void width;

        this.summaryValue.setText(this.fmt(snapshot.coins));

        // 收入速率 = 已售总量 / 已过天数（粗略），用 formatRate 避免显示成 0
        const days = Math.max(1, snapshot.day);
        const totalSold = Object.values(snapshot.sold).reduce((sum, n) => sum + n, 0);
        const perDay = totalSold / days;
        this.rateValue.setText(formatRate(perDay / snapshot.secondsPerDay));

        for (const product of snapshot.products) {
            const row = this.productRows.get(product.id);
            if (!row) continue;

            const stock = snapshot.stock[product.id] ?? 0;
            const unlocked = snapshot.level >= product.unlockLevel;

            row.name.setText(unlocked ? product.name : `${product.name}（未解锁）`);
            row.name.setAlpha(unlocked ? 1 : 0.45);
            row.stock.setText(`库存 ${stock} / ${product.stockCap}`);
            row.stock.setAlpha(unlocked ? 1 : 0.45);
            row.price.setText(`售价 ${this.fmt(this.runtime.getState().priceOf(product.id))}`);

            row.buyButton.setAlpha(unlocked ? 1 : 0.45);
            row.sellButton.setAlpha(unlocked ? 1 : 0.45);
        }
    }
}
