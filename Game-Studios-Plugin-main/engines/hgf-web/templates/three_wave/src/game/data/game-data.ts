/**
 * 静态配置：运行时只读。
 *
 * 数值层只放规则；3D 外观参数放 scene 层，颜色 token 放 index.css。
 * 9 种小怪 + 每 5 波 BOSS + 显式波次。
 */

export type WeaponMode = 'machinegun' | 'shotgun';

/** 武器模式：机枪=平行弹幕高射速；霰弹=扇形5发近距高伤 */
export const WEAPON_MODES: Record<WeaponMode, { name: string; icon: string; pellets: number; spread: number; dmgMul: number; rateMul: number; speedMul: number; desc: string }> = {
    machinegun: { name: '机枪', icon: '🔫', pellets: 0, spread: 0, dmgMul: 1, rateMul: 1, speedMul: 1,
        desc: '平行弹幕 · 高射速 · 远程稳定' },
    shotgun: { name: '霰弹枪', icon: '💥', pellets: 5, spread: 0.14, dmgMul: 1.5, rateMul: 0.45, speedMul: 0.7,
        desc: '扇形 5 发 · 近距高伤 · 射速慢' },
};

export type WeaponStats = {
    damage: number;
    rate: number;
    barrels: number;
    /** @deprecated 平行弹幕：保留字段仅为了旧存档兼容，不再参与射击方向 */
    spread: number;
    pierce: number;
    speed: number;
    crit: number;
    /** 弹片风暴：击杀时爆出的致命弹片数（0 = 无） */
    shrapnel: number;
    /** 磁力弹道：每秒转向速度（0 = 直线） */
    magnet: number;
    /** 震荡弹头：命中击退距离倍率加成（0 = 无击退，局内三选一升级） */
    knockback: number;
};

export type UpgradeConfig = {
    key: keyof WeaponStats;
    icon: string;
    name: string;
    max: number;
    desc: string;
};

/** 工坊永久模块：与关卡内三选一**零重叠**的底层规则强化（跨局保留） */
export type ModuleConfig = {
    key: string;
    icon: string;
    name: string;
    max: number;
    desc: string;
    /** 每级效果数值，scene/domain 按 key 解释 */
    value: number;
};

export const MODULES: readonly ModuleConfig[] = [
    { key: 'critDmg', icon: '💢', name: '暴击倍率', max: 4, value: 0.5,
      desc: '暴击伤害从 ×2 提升到 ×2.5/×3/…' },
    { key: 'bulletSize', icon: '⚪', name: '重装弹体', max: 4, value: 0.35,
      desc: '子弹变粗变大，命中判定更宽' },
    { key: 'goldGain', icon: '💰', name: '赏金猎手', max: 4, value: 0.25,
      desc: '击杀金币 +25%，更快攒波间商店' },
    { key: 'expGain', icon: '📘', name: '战术教材', max: 4, value: 0.2,
      desc: '击杀经验 +20%，更快升级三选一' },
    { key: 'toxicRes', icon: '😷', name: '防毒面具', max: 3, value: 0.3,
      desc: '毒雾减速效果减弱 30%/60%/90%' },
    { key: 'shieldCap', icon: '🛡', name: '盾牌仓库', max: 3, value: 1,
      desc: '护盾可同时持有 +1 个（商店买更多）' },
    { key: 'startLife', icon: '❤', name: '装甲板', max: 3, value: 1,
      desc: '初始生命 +1，容错更高' },
    { key: 'startDamage', icon: '🔧', name: '枪管校准', max: 3, value: 1,
      desc: '开局基础伤害 +1，前期更好清怪' },
] as const;

/** 工坊价格 = base + level*step（模块与科研升级共用同一价格曲线） */
export function moduleCost(level: number): number {
    return BALANCE.researchCostBase + level * BALANCE.researchCostStep + 1;
}

/** 小怪机制标签：由 scene 层解释执行 */
export type EnemyTrait = 'plain' | 'fast' | 'armored' | 'toxic' | 'splitter' | 'shielded'
    | 'bomber' | 'charger' | 'hauler' | 'boss';

export type EnemyType = {
    id: string;
    name: string;
    trait: EnemyTrait;
    /** 波次权重（同波内抽怪），BOSS 为 0 */
    weight: number;
    scale: number;
    /** 主体色相：scene 层用它给部件实例上色 */
    skin: string;
    body: string;
    accent: string;
    hp: number;
    speedMin: number;
    speedMax: number;
    exp: number;
    /** 最早出现的波次 */
    minWave: number;
    /** 机制数值：护盾次数 / 分裂数量 / 毒区时长 / 减伤系数 / BOSS 召唤间隔 */
    mechanic: number;
};

export type EliteAffix = {
    id: string;
    name: string;
    icon: string;
    color: string;
    minWave: number;
    weight: number;
    hpMul: number;
    speedMul: number;
    shieldAdd: number;
    expMul: number;
    goldMul: number;
};

export type WaveConfig = {
    wave: number;
    /** 本波需要击杀的目标数（不含 BOSS 召唤物） */
    targetKills: number;
    /** 同屏刷怪间隔 */
    spawnInterval: number;
    /** 每次刷几只 */
    batch: number;
    boss: boolean;
};

export const BALANCE = {
    startHp: 5,
    /**
     * 经验曲线：前 3 档手调（1→2 级 8，2→3 级 18，3→4 级 32），之后二次增长
     *   need(L) = 8 + 8·(L-1) + 1·(L-1)²   → 41 / 56 / 73 / 93 / 113 / …
     *
     * 旧实现是复利（need ×1.35 + 8），后期门槛指数爆炸：16 级 2690、20 级 8990。
     * 但每波经验只随击杀数线性涨（W20 一波 ~220），结果 L20 从 W20 到 W48 有 11 波
     * 整波零升级（无尽模式最长 22 波）。二次曲线让「升级一次要几波」稳定在 2~3 波。
     */
    startExpNeed: 8,
    expNeedEarly: [8, 18, 32] as const,
    expNeedBase: 8,
    expNeedLinear: 8,
    expNeedQuad: 1.0,
    comboWindow: 2.2,
    roadHalfWidth: 5.2,
    spawnX: 6,
    spawnZNear: -45,
    spawnZFar: -60,
    turretZ: 45,
    aimZ: -28,
    maxZombies: 1500,
    /** 波间喘息（秒） */
    waveBreak: 2.0,
    /** 每几波一次 BOSS */
    bossEvery: 5,
    /** 毒区：射速惩罚倍率与持续时间 */
    toxicSlow: 1.6,
    toxicDuration: 3.2,
    /* —— 击退（旧实现每发都推，16 发/秒 = 每秒 6 个身位，怪永远靠不过来）—— */
    /** 每发基础击退距离（0 = 完全没有击退，必须先升「震荡弹头」） */
    knockbackBase: 0,
    /** 每次升级「震荡弹头」增加的击退距离 */
    knockbackPerLevel: 0.55,
    /** 单只僵尸的击退内置冷却（秒）：避免高射速把怪按在远处 */
    knockbackCooldown: 0.5,
    /** BOSS 击退抗性 0.85（只吃 15% 击退） */
    bossKnockbackResist: 0.85,
    /** 护盾僵尸破盾所需命中次数 */
    shieldHits: 3,
    /** 经济：击杀掉金币区间与道具定价 */
    goldMin: 1,
    goldMax: 3,
    bossGold: 25,
    costNuke: 60,
    costShield: 40,
    costFreeze: 35,
    /** 冰冻持续秒 */
    freezeDuration: 3,
    /** 科研点：每局结束按 击杀/researchKillDiv + 波次×researchWaveMul 结算 */
    researchKillDiv: 5,
    researchWaveMul: 2,
    /** 首页工坊升级价格 = base + level*step */
    researchCostBase: 3,
    researchCostStep: 2,
    tickSeconds: 1,
    maxOfflineSeconds: 0,
    /** 尸潮冲锋：起始波、周期（每 N 波一次）、冲锋只出疾行尸且刷怪间隔骤减的秒数 */
    rushStartWave: 7,
    rushEvery: 5,
    rushDuration: 4,
    rushInterval: 0.18,
    /** BOSS 掉落技能：拾取后持续时间（秒）与冷却（秒） */
    skillFreezeAll: 4,
    skillRampage: 6,
    /* —— BOSS 压迫感（没有这些它就是个高血皮靶子）—— */
    /** BOSS 免硬直：子弹只掉血不打断推进，只有冰冻能停住它 */
    bossPoise: true,
    /** 酸弹：发射间隔（秒）/ 弹速 / 命中扣血 */
    bossSpitInterval: 5.5,
    bossSpitSpeed: 22,
    bossSpitDamage: 1,
    /** 酸弹命中后附加的毒区减速秒数 */
    bossSpitToxic: 2.2,
    /** 血量低于该比例进入狂暴：速度 ×1.7、召唤间隔 ×0.55、吐酸间隔 ×0.6 */
    bossEnrageAt: 0.5,
    /** BOSS 血量按关卡难度倍率的指数（0.85：比小怪涨得慢一点但仍随关变强） */
    bossHpMulExp: 0.85,
    /** 关卡模式 BOSS 每波加血（跟着局内成长走，避免后期被半秒融化） */
    bossHpPerWave: 18,
    /** 无尽模式额外二次加血系数：第 10 波后每多 1 波，血量 +系数×波差² */
    bossHpEndlessQuad: 12,
    /* —— 新三怪（投弹/冲锋/驮尸）—— */
    /** 投弹尸：投掷间隔（秒）与投掷距离的随机散布（让它不是精确火炮） */
    bomberScatter: 2.5,
    /** 冲锋尸：冲刺速度倍率与冲刺时长（秒） */
    chargerDashMul: 3.2,
    chargerDashTime: 1.6,
    /** 驮尸：死亡时弹出驮着的盾卫（数量 = mechanic） */
    haulerPassengerHp: 2,
    /* —— 小怪追赶玩家成长（旧实现：关卡 hpMul 是常数，同一关 10~48 波怪血不变，
       玩家 10 波能涨 12× DPS → W5 之后所有小怪一发死）—— */
    /** 每关【末波】小怪血量 = 首波的多少倍（追上玩家局内升级；固定倍数避免长关卡指数爆炸） */
    enemyHpEndMul: 10,
    /** 无尽模式没有终点：按这么多波涨 10 倍一档 */
    enemyHpEndlessSpan: 30,
    /** 波次速度成长：每波 +1.5%（上限 +45%），避免纯堆血变成木桩 */
    enemySpeedWaveGrowth: 0.015,
    enemySpeedWaveCap: 0.45,
    /** 关卡模式通关波数（第 1 关；后续关在 LEVELS 表） */
    levelsTotalWave: 10,
} as const;

/**
 * 小怪血量倍率 = 关卡难度 × 波次成长。
 *
 * 关卡 hpMul 只决定「这一关有多强」；波次成长负责追赶玩家局内的升级。
 * 成长率按关卡长度反推，保证**每一关的末波都是首波的 10 倍**：
 *   L1（10 波）每波 ×1.29；L20（48 波）每波 ×1.05。
 * 早先用固定 1.16 复利，L20 末波会到 17981×，怪直接变成无敌墙。
 */
export function enemyHpMulFor(levelHpMul: number, wave: number, totalWaves = 0): number {
    const span = totalWaves > 1 ? totalWaves - 1 : BALANCE.enemyHpEndlessSpan;
    const perWave = Math.pow(BALANCE.enemyHpEndMul, 1 / span);
    return Math.max(0.1, levelHpMul) * Math.pow(perWave, Math.max(0, wave - 1));
}

/** 小怪速度倍率 = 关卡速度 × 波次成长（有上限，避免后期玩家完全来不及反应） */
export function enemySpeedMulFor(levelSpeedMul: number, wave: number): number {
    const grown = Math.min(BALANCE.enemySpeedWaveCap, Math.max(0, wave - 1) * BALANCE.enemySpeedWaveGrowth);
    return Math.max(0.1, levelSpeedMul) * (1 + grown);
}

export const WEAPON_BASE: WeaponStats = {
    damage: 1,
    rate: 0.125,
    barrels: 2,
    spread: 0.07,
    pierce: 0,
    speed: 55,
    crit: 0,
    shrapnel: 0,
    magnet: 0,
    knockback: 0,
};

export const UPGRADES: readonly UpgradeConfig[] = [
    { key: 'rate', icon: '⚡', name: '高速枪机', max: 5, desc: '射速 +25%，倾泻更多子弹' },
    { key: 'damage', icon: '💥', name: '穿甲弹', max: 5, desc: '每发伤害 +1，两枪变一枪' },
    { key: 'barrels', icon: '🔱', name: '多管齐射', max: 4, desc: '每次开火 +1 条弹道，弹幕更宽' },
    { key: 'pierce', icon: '🎯', name: '贯穿弹头', max: 3, desc: '子弹可多穿透 1 个僵尸' },
    { key: 'crit', icon: '✨', name: '幸运弹', max: 4, desc: '暴击率 +12%，暴击造成双倍伤害' },
    { key: 'speed', icon: '🚀', name: '高压膛线', max: 3, desc: '弹速 +30%，更快命中远处目标' },
    { key: 'shrapnel', icon: '🔪', name: '弹片风暴', max: 3, desc: '击杀爆出致命弹片，溅射周围僵尸' },
    { key: 'magnet', icon: '🧲', name: '磁力弹道', max: 3, desc: '子弹轻微追踪最近的目标' },
    { key: 'knockback', icon: '🥊', name: '震荡弹头', max: 3,
      desc: '命中把僵尸轰退（每 0.5 秒最多一次），拉开安全距离' },
] as const;

/** 9 种小怪：外观（皮肤/衣服/标识色）+ 机制都不同 */
export const ENEMY_TYPES: readonly EnemyType[] = [
    { id: 'walker', name: '行尸', trait: 'plain', weight: 0.26, scale: 1,
        skin: '#8fb56a', body: '#4a6b3a', accent: '#7a2b22',
        hp: 2, speedMin: 2.2, speedMax: 3.4, exp: 1, minWave: 1, mechanic: 0 },
    { id: 'runner', name: '疾行尸', trait: 'fast', weight: 0.15, scale: 0.82,
        skin: '#c8e86a', body: '#5f7a2e', accent: '#f0f59c',
        hp: 1, speedMin: 4.6, speedMax: 6.2, exp: 1, minWave: 1, mechanic: 0 },
    { id: 'brute', name: '装甲尸', trait: 'armored', weight: 0.13, scale: 1.38,
        skin: '#8b8f86', body: '#3b4140', accent: '#c7ced2',
        hp: 6, speedMin: 1.4, speedMax: 2.1, exp: 2, minWave: 2, mechanic: 0.5 },
    { id: 'toxic', name: '毒爆尸', trait: 'toxic', weight: 0.09, scale: 1.05,
        skin: '#a8d94a', body: '#4d7022', accent: '#e4ff5a',
        hp: 3, speedMin: 2.0, speedMax: 3.0, exp: 2, minWave: 3, mechanic: BALANCE.toxicDuration },
    { id: 'splitter', name: '裂变尸', trait: 'splitter', weight: 0.08, scale: 1.12,
        skin: '#b487d8', body: '#5b3675', accent: '#e8b9ff',
        hp: 4, speedMin: 1.9, speedMax: 2.8, exp: 2, minWave: 3, mechanic: 2 },
    { id: 'shield', name: '盾卫尸', trait: 'shielded', weight: 0.08, scale: 1.16,
        skin: '#7ea8c9', body: '#2d4a63', accent: '#d6ecff',
        hp: 3, speedMin: 1.7, speedMax: 2.4, exp: 2, minWave: 4, mechanic: BALANCE.shieldHits },
    /* —— 行为变化大的三种（第 6 波起加入，压轴出场的威胁）—— */
    { id: 'bomber', name: '投弹尸', trait: 'bomber', weight: 0.08, scale: 1.0,
        skin: '#d8b487', body: '#7a5a2e', accent: '#ffd05a',
        // mechanic = 投弹间隔秒；蹲在远处不推进，必须优先击杀
        hp: 4, speedMin: 1.2, speedMax: 1.6, exp: 3, minWave: 6, mechanic: 4.0 },
    { id: 'charger', name: '冲锋尸', trait: 'charger', weight: 0.07, scale: 1.08,
        skin: '#e07a5a', body: '#7a2e1d', accent: '#ffb0a0',
        // mechanic = 冲刺触发距离（z 越过该值后起跑）；冲刺期间霸体
        hp: 3, speedMin: 1.6, speedMax: 2.0, exp: 3, minWave: 6, mechanic: -15 },
    { id: 'hauler', name: '驮尸', trait: 'hauler', weight: 0.06, scale: 1.45,
        skin: '#9a7ab0', body: '#4a2a5f', accent: '#e0c0ff',
        // mechanic = 驮着的盾卫数（死亡时逐个弹出）
        hp: 8, speedMin: 1.1, speedMax: 1.5, exp: 4, minWave: 7, mechanic: 2 },
] as const;

export const BOSS_TYPE: EnemyType = {
    id: 'boss', name: '尸潮领主', trait: 'boss', weight: 0, scale: 2.3,
    skin: '#d86a5a', body: '#4a1d1a', accent: '#ffd05a',
    hp: 60, speedMin: 1.0, speedMax: 1.4, exp: 8, minWave: BALANCE.bossEvery, mechanic: 4.5,
};

/** 精英词条：第 4 波起小怪随机带 1 个，高波率可叠 2 个；经验/金币翻倍，外观加光环 */
export const ELITE_AFFIXES: readonly EliteAffix[] = [
    { id: 'swift', name: '迅捷', icon: '💨', color: '#f0f59c', minWave: 4, weight: 0.25,
      hpMul: 1, speedMul: 1.5, shieldAdd: 0, expMul: 2, goldMul: 2 },
    { id: 'bulwark', name: '铁壁', icon: '🛡', color: '#c7ced2', minWave: 4, weight: 0.25,
      hpMul: 2.2, speedMul: 0.85, shieldAdd: 2, expMul: 2, goldMul: 2 },
    { id: 'venom', name: '剧毒', icon: '☣', color: '#c8ff4a', minWave: 5, weight: 0.2,
      hpMul: 1.4, speedMul: 1.1, shieldAdd: 0, expMul: 2, goldMul: 2 },
    { id: 'vampire', name: '嗜血', icon: '🩸', color: '#ff5a5a', minWave: 6, weight: 0.15,
      hpMul: 1.8, speedMul: 1.2, shieldAdd: 0, expMul: 2, goldMul: 2 },
    { id: 'gilded', name: '鎏金', icon: '💰', color: '#ffd75e', minWave: 5, weight: 0.15,
      hpMul: 1.3, speedMul: 1, shieldAdd: 0, expMul: 3, goldMul: 4 },
] as const;

/* ---------------- 波间随机事件 ---------------- */

export type WaveEventChoice = {
    id: string;
    label: string;
    icon: string;
    /** 由 domain 解释执行 */
    effect: string;
};

export type WaveEvent = {
    id: string;
    title: string;
    desc: string;
    choices: readonly WaveEventChoice[];
};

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

/** 波次数值：目标击杀数递增，每 5 波 BOSS；超过表长按末行公式外推 */
export const WAVES: readonly WaveConfig[] = [
    { wave: 1, targetKills: 6, spawnInterval: 1.35, batch: 1, boss: false },
    { wave: 2, targetKills: 9, spawnInterval: 1.2, batch: 1, boss: false },
    { wave: 3, targetKills: 12, spawnInterval: 1.05, batch: 2, boss: false },
    { wave: 4, targetKills: 15, spawnInterval: 0.95, batch: 2, boss: false },
    { wave: 5, targetKills: 18, spawnInterval: 0.9, batch: 2, boss: true },
    { wave: 6, targetKills: 20, spawnInterval: 0.85, batch: 2, boss: false },
    { wave: 7, targetKills: 24, spawnInterval: 0.75, batch: 3, boss: false },
    { wave: 8, targetKills: 28, spawnInterval: 0.7, batch: 3, boss: false },
    { wave: 9, targetKills: 32, spawnInterval: 0.65, batch: 3, boss: false },
    { wave: 10, targetKills: 36, spawnInterval: 0.6, batch: 3, boss: true },
] as const;

export function waveConfig(wave: number): WaveConfig {
    const exact = WAVES.find((w) => w.wave === wave);
    if (exact) return exact;
    const base = WAVES[WAVES.length - 1]!;
    const extra = wave - base.wave;
    return {
        wave,
        targetKills: base.targetKills + extra * 5,
        spawnInterval: Math.max(0.38, base.spawnInterval - extra * 0.02),
        batch: Math.min(5, base.batch + Math.floor(extra / 4)),
        boss: wave % BALANCE.bossEvery === 0,
    };
}

/**
 * BOSS 血量 = 基础 + 波次成长，再乘关卡难度倍率。
 *
 * 旧实现直接读 WAVES 表里的固定 60/110，关卡 hpMul 完全没套上——
 * 第 20 关（小怪血 ×9.55）的 BOSS 只有 180 血，等于 9 只行尸。
 * 现在：基础 × (关卡 hpMul)^0.85（比小怪慢一点但同样随关变强），
 * 再加二次项保证无尽后期不会一梭子秒掉。
 */
/**
 * BOSS 血量：基础 + 波次成长，再乘**当前波的小怪血量倍率**。
 *
 * 旧实现直接读 WAVES 表里的固定 60/110，关卡 hpMul 完全没套上。
 * 现在与同波小怪共用 enemyHpMulFor()，保证 BOSS 永远比杂兵厚一档，
 * 不会出现「小怪 2.78×、BOSS 还是 1× 基数」的倒挂。
 */
export function bossHpFor(wave: number, levelHpMul = 1, endless = false, totalWaves = 0): number {
    const base = BOSS_TYPE.hp + wave * BALANCE.bossHpPerWave;
    // BOSS 比小怪慢一点跟进（指数 0.85），否则后期厚到打不动
    const enemyScale = Math.pow(enemyHpMulFor(levelHpMul, wave, totalWaves), BALANCE.bossHpMulExp);
    const quad = endless ? Math.max(0, wave - 10) ** 2 * BALANCE.bossHpEndlessQuad : 0;
    return Math.round(base * Math.max(1, enemyScale) + quad);
}

export function enemiesForWave(wave: number): readonly EnemyType[] {
    return ENEMY_TYPES.filter((type) => type.minWave <= wave);
}

/* ---------------- 每日挑战修饰 ---------------- */

export type DailyMod = {
    id: string;
    name: string;
    icon: string;
    desc: string;
    /** 数值作用点由 domain/scene 解释：金币/经验倍率、刷怪间隔倍率、商店禁用 */
    goldMul: number;
    expMul: number;
    spawnMul: number;
    shopDisabled: boolean;
};

export const DAILY_MODS: readonly DailyMod[] = [
    { id: 'rich', name: '尸潮淘金日', icon: '💰', desc: '金币 ×2，经验正常',
      goldMul: 2, expMul: 1, spawnMul: 1, shopDisabled: false },
    { id: 'frenzy', name: '狂乱周五', icon: '🔥', desc: '刷怪加速 ×1.3，金币 ×1.5',
      goldMul: 1.5, expMul: 1, spawnMul: 0.77, shopDisabled: false },
    { id: 'study', name: '科研之夜', icon: '⚗', desc: '经验 ×2，金币减半',
      goldMul: 0.5, expMul: 2, spawnMul: 1, shopDisabled: false },
    { id: 'hardline', name: '铁血纪律', icon: '🚫', desc: '波间商店禁用，经验 ×1.5',
      goldMul: 1, expMul: 1.5, spawnMul: 1, shopDisabled: true },
    { id: 'horde', name: '暴走尸潮', icon: '💀', desc: '刷怪加速 ×1.5，经验 ×1.5',
      goldMul: 1, expMul: 1.5, spawnMul: 0.67, shopDisabled: false },
] as const;

/** 按日期稳定选一个修饰（本地时区） */
export function dailyModFor(date = new Date()): DailyMod {
    const seed = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
    return DAILY_MODS[seed % DAILY_MODS.length]!;
}

/** 本周轮换顺序（预览用：今天 + 后两天） */
export function dailyModPreview(date = new Date(), count = 3): readonly { mod: DailyMod; when: string }[] {
    const out: { mod: DailyMod; when: string }[] = [];
    for (let i = 0; i < count; i += 1) {
        const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + i);
        out.push({
            mod: dailyModFor(d),
            when: i === 0 ? '今天' : i === 1 ? '明天' : `${d.getMonth() + 1}/${d.getDate()}`,
        });
    }
    return out;
}

/* ---------------- 成就 ---------------- */

export type Achievement = {
    id: string;
    name: string;
    icon: string;
    desc: string;
    /** 达成条件：按快照字段比较（endless 用于区分「无尽模式」专属成就） */
    check: (s: { score: number; wave: number; level: number; killsTotal: number; endless: boolean }) => boolean;
    /** 奖励科研点 */
    reward: number;
};

export const ACHIEVEMENTS: readonly Achievement[] = [
    { id: 'first_blood', name: '初次防卫', icon: '🩸', desc: '单局击杀达到 10', reward: 2,
      check: (s) => s.score >= 10 },
    { id: 'century', name: '百人斩', icon: '🗡', desc: '单局击杀达到 100', reward: 6,
      check: (s) => s.score >= 100 },
    { id: 'wave10', name: '坚守十波', icon: '🏰', desc: '抵达第 10 波', reward: 6,
      check: (s) => s.wave >= 10 },
    { id: 'endless20', name: '无尽行者', icon: '♾', desc: '无尽模式抵达第 20 波', reward: 10,
      check: (s) => s.endless && s.wave >= 20 },
    { id: 'lv8', name: '武器大师', icon: '⚙', desc: '单局武器等级达到 8', reward: 4,
      check: (s) => s.level >= 8 },
    { id: 'boss5', name: '弑君者', icon: '👑', desc: '击败 5 只尸潮领主（累计）', reward: 8,
      check: (s) => s.killsTotal >= 5 },
];

/* ---------------- 多关卡定义 ---------------- */

export type LevelDef = {
    id: number;
    name: string;
    /** 通关波数 */
    waves: number;
    /** 场景色板（scene 层用） */
    palette: { bg: string; road: string; line: string; edgeRed: string; edgeWhite: string };
    /** 怪物权重修正（id → 权重倍率，1 = 不变） */
    weightMul: Record<string, number>;
    /** 怪物血量/速度倍率（难度） */
    hpMul: number;
    speedMul: number;
    /** 通关科研点奖励 = stars × reward */
    starReward: number;
    /** 本关特性 id（LEVEL_TRAITS） */
    trait: string;
    /** 本关特色怪 id（权重加成的怪，选关展示用） */
    featuredEnemies: string[];
};

/** 关卡特性：全局规则级修正（选关可见，进关生效） */
export type LevelTrait = {
    id: string;
    name: string;
    icon: string;
    desc: string;
    /** scene 层解释：僵尸速度倍率修正（叠加在关卡 speedMul 之上） */
    zombieSpeedMul: number;
    /** domain 解释：击杀经验倍率 */
    expMul: number;
    /** domain 解释：漏怪伤害（1 = 正常扣 1） */
    leakDamage: number;
    /** domain 解释：初始金币 */
    startGold: number;
};

export const LEVEL_TRAITS: readonly LevelTrait[] = [
    { id: 'none', name: '标准', icon: '⚖', desc: '无特殊规则',
      zombieSpeedMul: 1, expMul: 1, leakDamage: 1, startGold: 0 },
    { id: 'frozen', name: '冰冻路面', icon: '🧊', desc: '僵尸滑行减速 15%，但成群出现',
      zombieSpeedMul: 0.85, expMul: 1.2, leakDamage: 1, startGold: 0 },
    { id: 'ember', name: '灼热沥青', icon: '🔥', desc: '僵尸加速 10%，击杀经验 +30%',
      zombieSpeedMul: 1.1, expMul: 1.3, leakDamage: 1, startGold: 0 },
    { id: 'fortified', name: '加固防线', icon: '🛡', desc: '开局 +15 金币，漏怪扣 2 生命',
      zombieSpeedMul: 1, expMul: 1, leakDamage: 2, startGold: 15 },
    { id: 'bloodmoon', name: '血月狂潮', icon: '🌙', desc: '击杀经验 ×1.5，漏怪扣 2 生命',
      zombieSpeedMul: 1.05, expMul: 1.5, leakDamage: 2, startGold: 0 },
] as const;

export function levelTrait(id: string): LevelTrait {
    return LEVEL_TRAITS.find((t) => t.id === id) ?? LEVEL_TRAITS[0]!;
}

/** 关卡主题种子：每关只写这一行，其余全部由公式生成 */
type LevelSeed = {
    name: string;
    /** 主题三色：背景 / 路面 / 虚线（护栏色由 line+bg 推导） */
    bg: string;
    road: string;
    line: string;
    /** 本关特色怪（权重 ×1.6，其余 ×0.8） */
    featured: string[];
    /** 难度系数（1 起，每关 +0.45 血 / +0.12 速 由公式叠加） */
    difficulty?: number;
    /** 本关特性（全局规则修正） */
    trait?: string;
};

/** 20 关主题表：加新关 = 加一行 */
const LEVEL_SEEDS: readonly LevelSeed[] = [
    { name: '黄昏公路', bg: '#1a0f0b', road: '#5d362c', line: '#f0ac1e', featured: [], trait: 'none' },
    { name: '寒霜高速', bg: '#0b1420', road: '#2e4358', line: '#9fd8ff', featured: ['runner', 'shield'], trait: 'frozen' },
    { name: '熔岩干线', bg: '#140505', road: '#4a1d14', line: '#ff8a3a', featured: ['brute', 'toxic'], trait: 'ember' },
    { name: '毒雾沼泽', bg: '#0a1408', road: '#2a3d1e', line: '#c8ff4a', featured: ['toxic', 'splitter'], trait: 'fortified' },
    { name: '钢铁废墟', bg: '#121418', road: '#3a3f46', line: '#c7ced2', featured: ['brute', 'shield'], trait: 'bloodmoon' },
    { name: '血月荒原', bg: '#180a0a', road: '#3d1a1a', line: '#ff5a5a', featured: ['runner', 'splitter'], trait: 'none' },
    { name: '酸雨隧道', bg: '#0e1208', road: '#2d3d20', line: '#a8d94a', featured: ['toxic', 'runner'], trait: 'ember' },
    { name: '极夜冰原', bg: '#060a12', road: '#1e2d42', line: '#7ec8ff', featured: ['shield', 'brute'], trait: 'frozen' },
    { name: '黄沙古道', bg: '#171208', road: '#4a3d1e', line: '#ffd75e', featured: ['splitter', 'shield'], trait: 'fortified' },
    { name: '霓虹都市', bg: '#0c0a18', road: '#2a2350', line: '#b487ff', featured: ['runner', 'brute'], trait: 'bloodmoon' },
    { name: '腐朽林地', bg: '#0d1206', road: '#2e3d1a', line: '#9db98a', featured: ['toxic', 'splitter'], trait: 'ember' },
    { name: '熔火之心', bg: '#1a0805', road: '#5a2010', line: '#ff8a3a', featured: ['brute', 'toxic'], trait: 'ember' },
    { name: '静默雪谷', bg: '#0a1016', road: '#26364a', line: '#bfe0ff', featured: ['shield', 'runner'], trait: 'frozen' },
    { name: '辐射禁区', bg: '#12140a', road: '#3a4020', line: '#e4ff5a', featured: ['toxic', 'brute'], trait: 'bloodmoon' },
    { name: '深渊峡谷', bg: '#08080f', road: '#1a1a30', line: '#8a7aff', featured: ['splitter', 'shield'], trait: 'none' },
    { name: '赤沙暴市', bg: '#160c06', road: '#4a2a18', line: '#ffab5a', featured: ['runner', 'toxic'], trait: 'fortified' },
    { name: '冰封炼狱', bg: '#0a0e18', road: '#22304a', line: '#6ab8ff', featured: ['brute', 'shield'], trait: 'frozen' },
    { name: '瘟疫之城', bg: '#0e1408', road: '#2a3a1e', line: '#b0e84a', featured: ['toxic', 'runner'], trait: 'ember' },
    { name: '钢铁洪流', bg: '#101318', road: '#30363e', line: '#d6ecff', featured: ['brute', 'runner'], trait: 'fortified' },
    { name: '终末王座', bg: '#12060c', road: '#3d1428', line: '#ff5a8a', featured: ['brute', 'splitter'], trait: 'bloodmoon' },
];

/** 由主题种子生成完整关卡定义 */
function buildLevel(id: number, seed: LevelSeed): LevelDef {
    // 色相推导护栏双色：虚线色亮化 / 背景色暗化（简单 HSL 偏移近似：直接用 line 与 bg 调和白）
    const edgeRed = seed.line;         // 主护栏色 = 主题色
    const edgeWhite = '#e8e4da';       // 副护栏统一暖白
    const featuredMul: Record<string, number> = {};
    for (const enemy of ENEMY_TYPES) {
        featuredMul[enemy.id] = seed.featured.includes(enemy.id) ? 1.6 : 0.8;
    }
    // 前 4 关手调数值（L1~L4 必须手感有台阶，不能靠公式摊平）
    const legacy: Record<number, { waves: number; hpMul: number; speedMul: number; starReward: number; palette?: LevelDef['palette']; weightMul?: Record<string, number> }> = {
        1: { waves: 10, hpMul: 1, speedMul: 1, starReward: 4 },
        2: { waves: 12, hpMul: 1.55, speedMul: 1.18, starReward: 6 },
        3: { waves: 15, hpMul: 2.3, speedMul: 1.35, starReward: 8 },
        4: { waves: 16, hpMul: 3.2, speedMul: 1.5, starReward: 10 },
    };
    const legacyDef = legacy[id];
    return {
        id,
        name: seed.name,
        waves: legacyDef?.waves ?? 8 + id * 2,
        // 第 5 关起公式外推：+0.85/关（L20 ≈ ×16，和玩家满改 81× 之间的差距由波次成长补）
        hpMul: legacyDef?.hpMul ?? 3.2 + (id - 4) * 0.85,
        speedMul: legacyDef?.speedMul ?? 1.5 + (id - 4) * 0.1,
        starReward: legacyDef?.starReward ?? 4 + id * 2,
        palette: {
            bg: seed.bg, road: seed.road, line: seed.line,
            edgeRed: legacyDef?.palette?.edgeRed ?? edgeRed,
            edgeWhite: legacyDef?.palette?.edgeWhite ?? edgeWhite,
        },
        weightMul: legacyDef?.weightMul ?? featuredMul,
        trait: seed.trait ?? 'none',
        featuredEnemies: seed.featured,
    };
}

export const LEVELS: readonly LevelDef[] = LEVEL_SEEDS.map((seed, i) => buildLevel(i + 1, seed));

/** 第 1/2/3 关保留手调色板精确值（与已上线版本一致） */
export function levelDef(id: number): LevelDef {
    const def = LEVELS.find((l) => l.id === id) ?? LEVELS[0]!;
    if (id === 1) {
        return { ...def, palette: { bg: '#1a0f0b', road: '#5d362c', line: '#f0ac1e', edgeRed: '#e0332a', edgeWhite: '#f4efe6' } };
    }
    if (id === 2) {
        return { ...def, palette: { bg: '#0b1420', road: '#2e4358', line: '#9fd8ff', edgeRed: '#4f8fc0', edgeWhite: '#e8f4ff' } };
    }
    if (id === 3) {
        return { ...def, palette: { bg: '#140505', road: '#4a1d14', line: '#ff8a3a', edgeRed: '#ff4a2a', edgeWhite: '#ffd0a0' } };
    }
    return def;
}

export function validateConfig(): string[] {
    const errors: string[] = [];
    const keys = new Set<string>();
    for (const upgrade of UPGRADES) {
        if (keys.has(upgrade.key)) errors.push(`升级 key 重复：${upgrade.key}`);
        keys.add(upgrade.key);
        if (upgrade.max <= 0) errors.push(`${upgrade.name} max 非法`);
    }
    const ids = new Set<string>();
    for (const enemy of ENEMY_TYPES) {
        if (ids.has(enemy.id)) errors.push(`怪物 id 重复：${enemy.id}`);
        ids.add(enemy.id);
        if (enemy.weight <= 0) errors.push(`${enemy.name} 权重非法`);
    }
    if (ENEMY_TYPES.length !== 9) errors.push(`小怪必须正好 9 种，当前 ${ENEMY_TYPES.length}`);
    for (const wave of WAVES) {
        if (wave.boss && wave.wave % BALANCE.bossEvery !== 0) errors.push(`第 ${wave.wave} 波 BOSS 标记与周期不符`);
        if (!wave.boss && wave.wave % BALANCE.bossEvery === 0) errors.push(`第 ${wave.wave} 波缺少 BOSS`);
    }
    // BOSS 压迫感参数：抗性/狂暴阈值必须在合法区间，否则等于又变回皮靶
    if (BALANCE.bossKnockbackResist < 0 || BALANCE.bossKnockbackResist >= 1) errors.push('BOSS 击退抗性须在 [0,1)');
    if (BALANCE.bossEnrageAt <= 0 || BALANCE.bossEnrageAt >= 1) errors.push('BOSS 狂暴阈值须在 (0,1)');
    if (BALANCE.bossSpitInterval <= 0) errors.push('BOSS 吐酸间隔必须为正');
    if (BALANCE.bossSpitDamage <= 0) errors.push('BOSS 酸弹伤害必须为正');
    if (bossHpFor(5, 1) <= 0) errors.push('BOSS 血量曲线异常');
    return errors;
}
