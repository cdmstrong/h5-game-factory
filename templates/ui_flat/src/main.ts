import Phaser from 'phaser';
import UIPlugin from 'phaser4-rex-plugins/dist/rexuiplugin.esm.js';
import { MainScene } from './scenes/main-scene';
import { initI18n } from './game/i18n';
import { TOKENS } from './theme/tokens';

/**
 * 启动配置。
 *
 * 三个必须项（都踩过）：
 *   - `plugins.scene` 里 key 必须是 `rexUI`（RexUI 靠这个名字注入）
 *   - `dom.createContainer: true`（inputText 等 DOM 组件需要）
 *   - `scale: FIT` + 设计分辨率 720×1280
 */
initI18n();

const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.WEBGL,
    parent: 'game',
    backgroundColor: '#0e1621',
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: TOKENS.design.width,
        height: TOKENS.design.height,
    },
    dom: {
        createContainer: true,
    },
    render: {
        antialias: true,
        roundPixels: false,
        powerPreference: 'high-performance',
    },
    plugins: {
        scene: [{ key: 'rexUI', plugin: UIPlugin, mapping: 'rexUI' }],
    },
    scene: [MainScene],
};

const game = new Phaser.Game(config);
(window as unknown as { __GAME__?: Phaser.Game }).__GAME__ = game;
