/**
 * 全局类型扩展。
 *
 * 注意：这个文件有顶层 import/export，因此是**模块作用域**，
 * `declare global` 必须写在模块里才生效。
 * 而 ambient module（`declare module 'x'`）必须写在**非模块**文件里，
 * 所以 phaser4-rex-plugins 的声明单独放在 `phaser4-rex.d.ts`。
 */
import type Phaser from 'phaser';

declare global {
    interface Window {
        __GAME__?: Phaser.Game;
        __SPIKE_UI_FLAT__?: {
            pageCount: number;
            activeTitle: string;
            coins: number;
            level?: number;
            day?: number;
        };
    }
}

export {};
