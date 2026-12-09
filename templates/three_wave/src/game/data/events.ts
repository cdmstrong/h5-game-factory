/** 波间随机事件。 */

import type { WaveEvent } from './types';

export const WAVE_EVENTS: readonly WaveEvent[] = [
    { id: 'supply', title: '🦺 路边补给站', desc: '一箱物资散落在路边，你只能带走一样。',
      choices: [
        { id: 'gold', label: '满车金币', icon: '💰', effect: 'gold:30' },
        { id: 'life', label: '急救包', icon: '❤', effect: 'hp:1' },
      ] },
    { id: 'cursed', title: '☠ 诅咒补给箱', desc: '箱子里是发光的弹药，但周围弥漫着毒雾。',
      choices: [
        { id: 'exp', label: '经验书 ×3', icon: '📘', effect: 'exp:3' },
        { id: 'shield', label: '护盾 +2', icon: '🛡', effect: 'shield:2' },
      ] },
    { id: 'workbench', title: '🔧 战地改装台', desc: '临时改装机枪，射速与威力不可兼得。',
      choices: [
        { id: 'damage', label: '重击弹头', icon: '💥', effect: 'weapon:damage+1' },
        { id: 'rate', label: '高速枪机', icon: '⚡', effect: 'weapon:rate*0.8' },
      ] },
] as const;
