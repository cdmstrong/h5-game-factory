/**
 * Spike C · 形态 2 验证的三个核心问题：
 *
 *   1. 双 WebGL 上下文能不能稳定共存（显存、上下文丢失）
 *   2. 输入怎么路由：Three canvas 在下、Phaser canvas 在上且透明，
 *      Three 的 pointer-events 必须是 none，由 Phaser 统一收输入再转发
 *   3. 坐标换算：Phaser 设计坐标（720×1280）→ 屏幕坐标 → Three NDC，
 *      FIT/letterbox 之后两条链路必须落到同一个点
 *
 * 场景：Three 画一个旋转的 3D 方块（背景层），
 *       Phaser 在透明画布上画 HUD + 一个 2D 按钮 + 一个"可穿透区"。
 *       点按钮触发 Phaser；点穿透区把坐标转成 NDC 射给 Three 拾取。
 */

export const DESIGN_WIDTH = 720;
export const DESIGN_HEIGHT = 1280;

export type SpikeCState = {
    /** Phaser 层收到并转发给 Three 的点击次数 */
    threePicks: number;
    /** Phaser 自己的按钮点击次数 */
    phaserClicks: number;
    /** 最近一次转发时换算出的 NDC（供断言精度） */
    lastNdc: { x: number; y: number } | null;
    /** Three 命中的对象名 */
    lastHit: string | null;
    /** 上下文丢失计数 */
    contextLost: number;
    /** 两个渲染器的显存估算（renderer.info） */
    threePrograms: number;
};
