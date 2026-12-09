/** 共享配置类型：武器/升级/模块/怪物/波次/每日/成就/关卡。 */

export type WeaponMode = 'machinegun' | 'shotgun';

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
    /** 震荡弹头：命中击退距离倍率加成（0 = 无击退） */
    knockback: number;
};

export type UpgradeConfig = {
    key: keyof WeaponStats;
    icon: string;
    name: string;
    max: number;
    desc: string;
};

export type ModuleConfig = {
    key: string;
    icon: string;
    name: string;
    max: number;
    desc: string;
    value: number;
};

export type EnemyTrait = 'plain' | 'fast' | 'armored' | 'toxic' | 'splitter' | 'shielded'
    | 'bomber' | 'charger' | 'hauler' | 'boss';

export type EnemyType = {
    id: string;
    name: string;
    trait: EnemyTrait;
    weight: number;
    scale: number;
    skin: string;
    body: string;
    accent: string;
    hp: number;
    speedMin: number;
    speedMax: number;
    exp: number;
    minWave: number;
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
    targetKills: number;
    spawnInterval: number;
    batch: number;
    boss: boolean;
};

export type WaveEventChoice = {
    id: string;
    label: string;
    icon: string;
    effect: string;
};

export type WaveEvent = {
    id: string;
    title: string;
    desc: string;
    choices: readonly WaveEventChoice[];
};

export type DailyMod = {
    id: string;
    name: string;
    icon: string;
    desc: string;
    goldMul: number;
    expMul: number;
    spawnMul: number;
    shopDisabled: boolean;
};

export type Achievement = {
    id: string;
    name: string;
    icon: string;
    desc: string;
    check: (s: { score: number; wave: number; level: number; killsTotal: number; endless: boolean }) => boolean;
    reward: number;
};

export type LevelDef = {
    id: number;
    name: string;
    waves: number;
    palette: { bg: string; road: string; line: string; edgeRed: string; edgeWhite: string };
    weightMul: Record<string, number>;
    hpMul: number;
    speedMul: number;
    starReward: number;
    trait: string;
    featuredEnemies: string[];
};

export type LevelTrait = {
    id: string;
    name: string;
    icon: string;
    desc: string;
    zombieSpeedMul: number;
    expMul: number;
    leakDamage: number;
    startGold: number;
};
