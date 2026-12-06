/**
 * `phaser4-rex-plugins@4.2.0` 没有 `types` 字段，也没有为 `dist/*.esm.js` 提供 `.d.ts`。
 *
 * 这是**ambient module 声明**，文件里不能有顶层 import/export，
 * 否则会变成模块增强（augmentation）而找不到目标。
 */
declare module 'phaser4-rex-plugins/dist/rexuiplugin.esm.js' {
    import type Phaser from 'phaser';

    export default class UIPlugin extends Phaser.Plugins.ScenePlugin {
        add: Record<string, (config: Record<string, unknown>) => unknown>;
    }
}
