import Phaser from 'phaser';
import { BridgeScene, PhaserSceneKey } from './scenes/bridge-scene';

/**
 * 官方 template-react-ts 的写法：从 React 里调一个工厂函数，
 * 返回 Phaser.Game，由宿主组件在 cleanup 里 destroy(true)。
 */
export function startPhaserGame(parent: HTMLElement): Phaser.Game {
    const config: Phaser.Types.Core.GameConfig = {
        type: Phaser.WEBGL,
        parent,
        backgroundColor: '#111a26',
        scale: {
            mode: Phaser.Scale.RESIZE,
            autoCenter: Phaser.Scale.CENTER_BOTH,
            width: parent.clientWidth || 720,
            height: parent.clientHeight || 480,
        },
        render: {
            antialias: true,
            powerPreference: 'high-performance',
        },
        scene: [BridgeScene],
    };

    const game = new Phaser.Game(config);
    (window as unknown as { __PHASER_GAME__?: Phaser.Game }).__PHASER_GAME__ = game;
    (window as unknown as { __PHASER_SCENE_KEY__?: string }).__PHASER_SCENE_KEY__ = PhaserSceneKey;
    return game;
}
