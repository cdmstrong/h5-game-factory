import Phaser from 'phaser';
import UIPlugin from 'phaser4-rex-plugins/dist/rexuiplugin.esm.js';
import { ProbeScene } from './scenes/probe-scene';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from './game-config';

/**
 * Spike A 的启动参数。
 *
 * RexUI 的接入方式（读源码确认）：
 *   - 默认导出是 `Plane`/`UIPlugin` 类（`Plugins.ScenePlugin` 子类）
 *   - 必须通过 `plugins.scene` 注册，key 必须是 `rexUI`
 *   - 没有 main/types 字段，所以 import 要写到 `dist/rexuiplugin.esm.js`
 */
const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.WEBGL,
    parent: 'game',
    backgroundColor: '#10141c',
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: DESIGN_WIDTH,
        height: DESIGN_HEIGHT,
    },
    render: {
        antialias: true,
        roundPixels: false,
        powerPreference: 'high-performance',
    },
    // RexUI 的 inputText / textAreaInput / canvasInput 会创建隐藏 <input>，
    // 没有 dom.createContainer 时直接抛 "No DOM Container set in game config"。
    dom: {
        createContainer: true,
    },
    plugins: {
        scene: [
            {
                key: 'rexUI',
                plugin: UIPlugin,
                mapping: 'rexUI',
            },
        ],
    },
    scene: [ProbeScene],
};

function rendererName(game: Phaser.Game): string {
    const type = game.renderer?.type as unknown;
    if (typeof type === 'string') return type.toUpperCase();
    if (typeof type === 'number') {
        return type === (Phaser as unknown as { WEBGL?: number }).WEBGL ? 'WEBGL' : `TYPE_${type}`;
    }
    return 'unknown';
}

function boot(): void {
    const game = new Phaser.Game(config);
    (window as unknown as { __GAME__?: Phaser.Game }).__GAME__ = game;

    const hud = document.getElementById('hud-line');
    const line = `phaser ${Phaser.VERSION} · ${rendererName(game)}`;
    if (hud) {
        hud.textContent = line;
        // ready 事件名在 v4 可能不同，兜底再写一次
        window.setTimeout(() => {
            hud.textContent = line;
        }, 1500);
    }

    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    void fontsReady.then(() => {
        const badge = document.getElementById('hud-fonts');
        const ok = document.fonts?.check?.('16px "Noto Sans SC"') ?? false;
        if (badge) badge.textContent = `fonts: ${ok ? 'ok' : 'missing'}`;
    });
}

boot();
