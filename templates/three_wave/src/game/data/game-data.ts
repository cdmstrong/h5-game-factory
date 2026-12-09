/**
 * 静态配置聚合入口：运行时只读。
 *
 * 具体数值按玩法域拆分到同目录模块中；`game-data.ts` 只负责聚合导出，
 * 兼容 `import { X } from '../data/game-data'` 的既有写法。
 */

export * from './types';
export * from './balance-core';
export * from './balance';
export * from './weapons';
export * from './modules';
export * from './enemies';
export * from './waves';
export * from './events';
export * from './daily';
export * from './achievements';
export * from './levels';
export * from './validate';
