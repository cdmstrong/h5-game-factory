/**
 * 核心平衡常量：运行时只读。
 *
 * 数值层只放规则；3D 外观参数放 scene 层，颜色 token 放 index.css。
 */

export const BALANCE = {
    startHp: 5,
    /**
     * 经验曲线：前 3 档手调（1→2 级 8，2→3 级 18，3→4 级 32），之后二次增长
     *   need(L) = 8 + 8·(L-1) + 1·(L-1)²   → 41 / 56 / 73 / 93 / 113 / …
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
    /** 每发基础击退距离（0 = 完全没有击退，必须先升「震荡弹头」） */
    knockbackBase: 0,
    /** 每次升级「震荡弹头」增加的击退距离 */
    knockbackPerLevel: 0.55,
    /** 单只僵尸的击退内置冷却（秒） */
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
    /** 尸潮冲锋：起始波、周期、冲锋只出疾行尸且刷怪间隔骤减的秒数 */
    rushStartWave: 7,
    rushEvery: 5,
    rushDuration: 4,
    rushInterval: 0.18,
    /** BOSS 掉落技能：拾取后持续时间（秒） */
    skillFreezeAll: 4,
    skillRampage: 6,
    /** BOSS 免硬直：子弹只掉血不打断推进，只有冰冻能停住它 */
    bossPoise: true,
    /** 酸弹：发射间隔（秒）/ 弹速 / 命中扣血 */
    bossSpitInterval: 5.5,
    bossSpitSpeed: 22,
    bossSpitDamage: 1,
    /** 酸弹命中后附加的毒区减速秒数 */
    bossSpitToxic: 2.2,
    /** 血量低于该比例进入狂暴 */
    bossEnrageAt: 0.5,
    /** BOSS 血量按关卡难度倍率的指数 */
    bossHpMulExp: 0.85,
    /** 关卡模式 BOSS 每波加血 */
    bossHpPerWave: 18,
    /** 无尽模式额外二次加血系数 */
    bossHpEndlessQuad: 12,
    /** 投弹尸：投掷距离的随机散布 */
    bomberScatter: 2.5,
    /** 冲锋尸：冲刺速度倍率与冲刺时长（秒） */
    chargerDashMul: 3.2,
    chargerDashTime: 1.6,
    /** 驮尸：死亡时弹出驮着的盾卫（数量 = mechanic） */
    haulerPassengerHp: 2,
    /** 每关【末波】小怪血量 = 首波的多少倍 */
    enemyHpEndMul: 10,
    /** 无尽模式没有终点：按这么多波涨 10 倍一档 */
    enemyHpEndlessSpan: 30,
    /** 波次速度成长 */
    enemySpeedWaveGrowth: 0.015,
    enemySpeedWaveCap: 0.45,
    /** 关卡模式通关波数（第 1 关；后续关在 LEVELS 表） */
    levelsTotalWave: 10,
} as const;
