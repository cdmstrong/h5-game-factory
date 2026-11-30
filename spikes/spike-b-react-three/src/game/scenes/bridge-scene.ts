import Phaser from 'phaser';
import { probe } from '../../probe/registry';

export const PhaserSceneKey = 'PhaserBridgeScene';

const FONT = '"Noto Sans SC", system-ui, sans-serif';

/**
 * 这个场景只做一件事：证明 Phaser 在 React 19 下能干净地创建、渲染、销毁。
 *
 * 观察点：
 *   - StrictMode 双挂载后是否只剩一个 canvas / 一个 Game
 *   - destroy(true) 之后 canvas 是否真的移除
 *   - React 通过事件而不是直接调 scene 方法来驱动它
 */
export class BridgeScene extends Phaser.Scene {
    private counter = 0;
    private label?: Phaser.GameObjects.Text;

    constructor() {
        super(PhaserSceneKey);
    }

    create(): void {
        const { width, height } = this.scale;

        this.cameras.main.setBackgroundColor(0x111a26);

        this.add.text(24, 20, 'Phaser 4 画布（React 挂载）', {
            fontFamily: FONT,
            fontSize: '22px',
            color: '#e7eef8',
        });

        this.add.text(24, 56, '点画布任何位置增加计数', {
            fontFamily: FONT,
            fontSize: '15px',
            color: '#8fa3bb',
        });

        this.label = this.add.text(24, 100, '计数：0', {
            fontFamily: FONT,
            fontSize: '28px',
            color: '#54c2f0',
        });

        this.input.on('pointerdown', () => {
            this.counter += 1;
            this.label?.setText(`计数：${this.counter}`);
        });

        probe.pass('Phaser scene create() 执行', `canvas ${width}×${height}`);

        // 交给 React 侧确认：scene 已就绪
        window.dispatchEvent(new CustomEvent('spike-b:scene-ready', { detail: { key: this.scene.key } }));

        this.events.once(Phaser.Scenes.Events.DESTROY, () => {
            probe.pass('Phaser scene destroy 钩子触发', 'DESTROY 事件已收到');
        });
    }

    getCount(): number {
        return this.counter;
    }
}
