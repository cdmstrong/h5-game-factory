/**
 * `phaser4-rex-plugins@4.2.0` 没有 `main` / `types` 字段，
 * 也没有为 `dist/*.esm.js` 提供 `.d.ts`。
 *
 * 结论（Spike A）：
 *   - 运行时可用（ESM 打包）
 *   - 类型不稳定 → 工厂的 `ui-rex` 适配层必须自己持有类型
 *   - 不要指望这个包的类型自动补全
 */
declare module 'phaser4-rex-plugins/dist/rexuiplugin.esm.js' {
    import Phaser from 'phaser';

    export default class UIPlugin extends Phaser.Plugins.ScenePlugin {
        add: Record<string, (config: Record<string, unknown>) => unknown>;
    }
}
