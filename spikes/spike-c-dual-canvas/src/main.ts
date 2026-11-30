import Phaser from 'phaser';
import { RouterScene } from './router-scene';
import { createThreeLayer } from './three-layer';
import type { SpikeCState } from './state';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from './state';

/**
 * 启动：先建 Three 层（z 0），再建 Phaser（z 1，透明）。
 *
 * 合成顺序：
 *   #stage
 *     ├── .three-layer  → Three canvas（不透明背景，pointer-events none）
 *     └── #game         → Phaser canvas（transparent: true，收全部输入）
 */
const state: SpikeCState = {
    threePicks: 0,
    phaserClicks: 0,
    lastNdc: null,
    lastHit: null,
    contextLost: 0,
    threePrograms: 0,
};

const threeContainer = document.getElementById('three-layer')!;
const threeLayer = createThreeLayer(threeContainer, state);

const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.WEBGL,
    parent: 'game',
    // 关键：Phaser canvas 必须透明，否则 3D 层永远看不见
    transparent: true,
    backgroundColor: undefined,
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: DESIGN_WIDTH,
        height: DESIGN_HEIGHT,
    },
    dom: { createContainer: true },
    render: { antialias: true, powerPreference: 'high-performance' },
    scene: [RouterScene],
};

const game = new Phaser.Game(config);
game.registry.set('threeLayer', threeLayer);
game.registry.set('spikeState', state);

(window as unknown as { __GAME__?: Phaser.Game }).__GAME__ = game;
(window as unknown as { __SPIKE_C_INIT__?: unknown }).__SPIKE_C_INIT__ = {
    threeCanvas: true,
    phaserParent: 'game',
    design: { width: DESIGN_WIDTH, height: DESIGN_HEIGHT },
};
