/**
 * 玩法规则：**唯一允许改状态的地方**。
 * 纯 TS，不 import three / react / DOM。
 *
 * 波次模型：
 *   - 每波有目标击杀数，达目标后进入 2 秒喘息，然后下一波
 *   - 每 5 波刷 BOSS（血条 + 周期召唤由 scene 执行，规则在这里记状态）
 *   - 击杀只由 scene dispatch('kill') 结算；漏怪 dispatch('leak')
 */

import { FAIL, OK, type ActionResult } from '../../framework/hgf/core/result';
import type { CommandResult, GameCommand, GameStateLike, TickResult } from '../../framework/hgf/app/game-state';
import { BALANCE, UPGRADES, WEAPON_BASE, waveConfig, ACHIEVEMENTS, dailyModFor, DAILY_MODS, MODULES, moduleCost, WAVE_EVENTS, WEAPON_MODES, LEVELS, levelDef, levelTrait, bossHpFor, enemyHpMulFor, enemySpeedMulFor, type UpgradeConfig, type WeaponStats, type DailyMod, type WaveEvent, type WeaponMode, type LevelTrait, validateConfig } from '../data/game-data';

export const GAME_STATE_VERSION = 1;

export type UpgradeChoice = {
    key: string;
    icon: string;
    name: string;
    desc: string;
    level: number;
    max: number;
};

export type GameSnapshot = {
    score: number;
    hp: number;
    level: number;
    exp: number;
    expNeed: number;
    combo: number;
    comboTime: number;
    weapon: WeaponStats;
    levels: Record<string, number>;
    choices: readonly UpgradeChoice[];
    paused: boolean;
    gameOver: boolean;
    /** 当前波次 */
    wave: number;
    waveKills: number;
    waveTarget: number;
    /** 波间喘息剩余秒；>0 时场景不刷怪 */
    waveBreak: number;
    waveBoss: boolean;
    bossHp: number;
    bossMaxHp: number;
    /** 毒区剩余秒；>0 时射速变慢 */
    toxicTime: number;
    /** 场景可直接读的波次配置 */
    spawnInterval: number;
    spawnBatch: number;
    /** 毒区射速倍率 */
    fireRateMultiplier: number;
    /** 金币经济 */
    gold: number;
    /** 冰冻剩余秒；>0 时僵尸停住（玩家仍可开火） */
    freezeTime: number;
    /** 预约冰冻秒数：波间商店买的冰冻，下一波开场才生效（>0 表示已预约） */
    pendingFreeze: number;
    /** 护盾次数：挡下一次漏怪 */
    shieldCharges: number;
    /** 局外科研点与首页已购等级（跨局保留） */
    research: number;
    metaLevels: Record<string, number>;
    /** 历史最高波次纪录（跨局保留） */
    bestWave: number;
    /** 今日修饰 */
    daily: DailyMod;
    /** 已解锁成就 id（跨局保留） */
    achievements: string[];
    /** 累计 BOSS 击杀（跨局保留） */
    bossesKilled: number;
    /** 拾取技能：狂暴剩余秒（射速×2） */
    rampageTime: number;
    /** 狂暴激活标记（scene 层放特效） */
    rampage: boolean;
    /** 狂暴射速倍率 */
    rampageMultiplier: number;
    /** 今日修饰倍率 */
    goldMultiplier: number;
    expMultiplier: number;
    /** 工坊模块等级（跨局永久） */
    modules: Record<string, number>;
    /** 模块派生：暴击倍率 / 击退加成 / 弹体加大 */
    critMultiplier: number;
    knockbackMul: number;
    bulletSizeAdd: number;
    /** 护盾容量上限 */
    shieldCapacity: number;
    /** 当前波间事件（null = 本波无事件） */
    event: WaveEvent | null;
    /** 当前武器模式 */
    weaponMode: WeaponMode;
    /** 切换武器冷却剩余秒（0 = 可切） */
    switchCooldown: number;
    /** 模式数值（scene 只读） */
    modeConfig: (typeof WEAPON_MODES)[WeaponMode];
    /** 关卡（levels：通关 N 波胜利）或无尽（endless：追求波次） */
    gameMode: 'levels' | 'endless';
    /** 关卡模式胜利 */
    victory: boolean;
    /** 关卡模式星级（1~3） */
    stars: number;
    /** 当前关卡 id（levels 模式） */
    levelId: number;
    /** 各关卡最佳星级（跨局） */
    levelStars: Record<number, number>;
    /** 已解锁的最高关卡 id（跨局） */
    unlockedLevel: number;
    /** 当前关卡名称 / 总波数（endless 为 0） */
    levelName: string;
    levelTotal: number;
    /** 关卡难度倍率与场景色板（scene 只读） */
    enemyHpMul: number;
    enemySpeedMul: number;
    levelPalette: { bg: string; road: string; line: string; edgeRed: string; edgeWhite: string };
    levelWeightMul: Record<string, number>;
    /** 本关特性与生效值（scene/UI 只读） */
    trait: LevelTrait;
    zombieSpeedMul: number;
    leakDamage: number;
    /** BOSS 狂暴中（血量 ≤ bossEnrageAt）：HUD 提示用 */
    bossEnraged: boolean;
    /** 对局序号：每次 restart / begin-game 递增，scene 用它检测并清空 3D 实体 */
    runId: number;
};

export class HighwayState implements GameStateLike {
    readonly VERSION = GAME_STATE_VERSION;

    /** 对局序号：restart / begin-game 时递增（不进存档，读档后从 0 开始即可） */
    runId = 0;

    score: number = 0;
    hp: number = BALANCE.startHp;
    level: number = 1;
    exp: number = 0;
    expNeed: number = BALANCE.startExpNeed;
    combo = 0;
    comboTime = 0;
    weapon: WeaponStats = { ...WEAPON_BASE };
    levels: Record<string, number> = {};
    choices: UpgradeChoice[] = [];
    paused = false;
    gameOver = false;

    wave = 1;
    waveKills = 0;
    waveBreak = 0;
    bossHp = 0;
    bossMaxHp = 0;
    toxicTime = 0;
    gold = 0;
    freezeTime = 0;
    pendingFreeze = 0;
    shieldCharges = 0;
    research = 0;
    metaLevels: Record<string, number> = {};
    /** 工坊永久模块等级（与局内升级零重叠的底层规则强化） */
    modules: Record<string, number> = {};
    bestWave = 1;
    daily: DailyMod = dailyModFor();
    achievements: string[] = [];
    bossesKilled = 0;
    rampageTime = 0;
    rampage = false;
    /** 波间事件（本波是否触发） */
    event: WaveEvent | null = null;
    eventRolledForWave = 0;
    weaponMode: WeaponMode = 'machinegun';
    switchCooldown = 0;
    gameMode: 'levels' | 'endless' = 'endless';
    victory = false;
    stars = 0;
    levelId = 1;
    levelStars: Record<number, number> = {};
    unlockedLevel = 1;

    constructor() {
        const errors = validateConfig();
        if (errors.length > 0) throw new Error(`配置错误：${errors.join('；')}`);
        this.beginWave(1);
        this.applyMetaBuild();
    }

    /** 科研点价格 */
    researchCost(key: string): number {
        const lv = this.metaLevels[key] ?? 0;
        return BALANCE.researchCostBase + lv * BALANCE.researchCostStep;
    }

    /** 模块等级（0 = 未购买） */
    moduleLevel(key: string): number {
        return this.modules[key] ?? 0;
    }

    /** 模块累计数值（等级 × 每级效果） */
    moduleValue(key: string): number {
        const config = MODULES.find((m) => m.key === key);
        return (config?.value ?? 0) * this.moduleLevel(key);
    }

    /* —— 模块生效规则 —— */
    /** 当前武器模式数值（规则真相；scene 只读） */
    get modeConfig(): (typeof WEAPON_MODES)[WeaponMode] { return WEAPON_MODES[this.weaponMode]; }
    /** 暴击倍率：基础 ×2，暴击倍率模块每级 +0.5 */
    get critMultiplier(): number { return 2 + this.moduleValue('critDmg'); }
    /** 命中击退距离（0 = 无击退；由局内「震荡弹头」三选一升级提供） */
    get knockbackMul(): number {
        return BALANCE.knockbackBase + this.weapon.knockback * BALANCE.knockbackPerLevel;
    }
    /** 击杀金币加成（与每日修饰相乘） */
    get goldGainMul(): number { return 1 + this.moduleValue('goldGain'); }
    /** 击杀经验加成（与每日修饰相乘） */
    get expGainMul(): number { return (1 + this.moduleValue('expGain')) * this.trait.expMul; }
    /** 本关特性（按 levelId 解析；endless 用标准） */
    get trait(): LevelTrait { return levelTrait(this.gameMode === 'levels' ? levelDef(this.levelId).trait : 'none'); }
    /** 关卡特性：僵尸速度修正（scene 用，叠加在 speedMul 上） */
    get traitZombieSpeedMul(): number { return this.trait.zombieSpeedMul; }
    /** 毒雾减速缓解：toxicSlow 从 1.6 降到 1.6*(1-res)，全抗后毒雾无效 */
    get toxicSlowReal(): number {
        const slow = BALANCE.toxicSlow;
        return 1 + (slow - 1) * (1 - Math.min(1, this.moduleValue('toxicRes')));
    }
    get fireRateMultiplier(): number { return this.toxicTime > 0 ? this.toxicSlowReal : 1; }
    /** 护盾容量上限（商店可买到的存量上限） */
    get shieldCapacity(): number { return 1 + Math.round(this.moduleValue('shieldCap')); }
    /** 初始生命 */
    get startHp(): number { return BALANCE.startHp + Math.round(this.moduleValue('startLife')); }
    /** 弹体加大量（scene 用） */
    get bulletSizeAdd(): number { return this.moduleValue('bulletSize'); }

    get waveTarget(): number { return waveConfig(this.wave).targetKills; }
    get waveBoss(): boolean { return waveConfig(this.wave).boss; }
    get spawnInterval(): number { return waveConfig(this.wave).spawnInterval; }
    get spawnBatch(): number { return waveConfig(this.wave).batch; }
    get rampageMultiplier(): number { return this.rampage ? 2 : 1; }
    get waveCleared(): boolean { return this.waveKills >= this.waveTarget && (!this.waveBoss || this.bossHp <= 0); }

    toSnapshot(): GameSnapshot {
        return {
            score: this.score,
            hp: this.hp,
            level: this.level,
            exp: this.exp,
            expNeed: this.expNeed,
            combo: this.combo,
            comboTime: this.comboTime,
            weapon: { ...this.weapon },
            levels: { ...this.levels },
            choices: this.choices.map((choice) => ({ ...choice })),
            paused: this.paused,
            gameOver: this.gameOver,
            wave: this.wave,
            waveKills: this.waveKills,
            waveTarget: this.waveTarget,
            waveBreak: this.waveBreak,
            waveBoss: this.waveBoss,
            bossHp: this.bossHp,
            bossMaxHp: this.bossMaxHp,
            toxicTime: this.toxicTime,
            spawnInterval: this.spawnInterval,
            spawnBatch: this.spawnBatch,
            fireRateMultiplier: this.fireRateMultiplier,
            gold: this.gold,
            freezeTime: this.freezeTime,
            pendingFreeze: this.pendingFreeze,
            shieldCharges: this.shieldCharges,
            research: this.research,
            metaLevels: { ...this.metaLevels },
            bestWave: this.bestWave,
            daily: this.daily,
            achievements: [...this.achievements],
            bossesKilled: this.bossesKilled,
            rampageTime: this.rampageTime,
            rampage: this.rampage,
            rampageMultiplier: this.rampageMultiplier,
            goldMultiplier: this.daily.goldMul * this.goldGainMul,
            expMultiplier: this.daily.expMul * this.expGainMul,
            modules: { ...this.modules },
            critMultiplier: this.critMultiplier,
            knockbackMul: this.knockbackMul,
            bulletSizeAdd: this.bulletSizeAdd,
            shieldCapacity: this.shieldCapacity,
            event: this.event ? { ...this.event } : null,
            weaponMode: this.weaponMode,
            switchCooldown: this.switchCooldown,
            modeConfig: this.modeConfig,
            gameMode: this.gameMode,
            victory: this.victory,
            stars: this.stars,
            levelId: this.levelId,
            levelStars: { ...this.levelStars },
            unlockedLevel: this.unlockedLevel,
            levelName: levelDef(this.levelId).name,
            levelTotal: this.gameMode === 'levels' ? levelDef(this.levelId).waves : 0,
            enemyHpMul: this.enemyHpMul,
            enemySpeedMul: this.enemySpeedMul,
            levelPalette: levelDef(this.levelId).palette,
            levelWeightMul: levelDef(this.levelId).weightMul,
            trait: this.trait,
            zombieSpeedMul: this.traitZombieSpeedMul,
            leakDamage: this.trait.leakDamage,
            bossEnraged: this.bossEnraged,
            runId: this.runId,
        };
    }

    /** BOSS 狂暴：血量低到阈值以下（scene 提速/加速召唤，HUD 显示警告） */
    get bossEnraged(): boolean {
        return this.bossMaxHp > 0 && this.bossHp > 0 && this.bossHp <= this.bossMaxHp * BALANCE.bossEnrageAt;
    }

    /**
     * 当前波的小怪血量倍率 = 关卡难度 × 波次成长（scene 每次刷怪都读它）。
     *
     * 旧实现直接用 levelDef().hpMul：那是关卡常数，整关 10~48 波都不变，
     * 而玩家在同一关内靠升级能涨 12× DPS → W5 之后所有小怪一发死。
     */
    get enemyHpMul(): number {
        const def = levelDef(this.levelId);
        return enemyHpMulFor(def.hpMul, this.wave, this.gameMode === 'levels' ? def.waves : 0);
    }

    /** 当前波的小怪速度倍率（关卡速度 × 波次成长，有上限） */
    get enemySpeedMul(): number {
        return enemySpeedMulFor(levelDef(this.levelId).speedMul, this.wave);
    }

    /** 每秒推进：COMBO 衰减、毒区计时、波间喘息 → 开下一波 */
    tick(steps: number): TickResult {
        // 换枪冷却与 COMBO 一样，即使在升级暂停中也走（避免面板卡住冷却）
        if (this.switchCooldown > 0) this.switchCooldown = Math.max(0, this.switchCooldown - steps);
        if (steps <= 0 || this.paused || this.gameOver) return { events: [] };
        if (this.comboTime > 0) {
            this.comboTime -= steps;
            if (this.comboTime <= 0) { this.comboTime = 0; this.combo = 0; }
        }
        if (this.toxicTime > 0) this.toxicTime = Math.max(0, this.toxicTime - steps);
        if (this.freezeTime > 0) this.freezeTime = Math.max(0, this.freezeTime - steps);
        if (this.rampageTime > 0) {
            this.rampageTime = Math.max(0, this.rampageTime - steps);
            this.rampage = this.rampageTime > 0;
        }
        if (this.switchCooldown > 0) this.switchCooldown = Math.max(0, this.switchCooldown - steps);
        if (this.waveBreak > 0) {
            this.waveBreak -= steps;
            if (this.waveBreak <= 0) {
                this.waveBreak = 0;
                this.beginWave(this.wave + 1);
            }
        }
        return { events: [] };
    }

    execute(command: GameCommand): CommandResult {
        switch (command.type) {
            case 'kill':
                return this.doKill(Number(command.payload?.exp ?? 1), command.payload?.boss === true,
                    Number(command.payload?.gold ?? 0));
            case 'boss-killed':
                return this.doBossKilled();
            case 'pickup-skill':
                return this.doPickupSkill(String(command.payload?.id ?? ''));
            case 'choose-event':
                return this.doChooseEvent(String(command.payload?.id ?? ''));
            case 'switch-weapon':
                return this.doSwitchWeapon();
            case 'begin-game':
                return this.doBeginGame(String(command.payload?.mode ?? 'endless'), Number(command.payload?.levelId ?? 1));
            case 'boss-hit':
                return this.doBossHit(Number(command.payload?.damage ?? 1));
            case 'leak':
                return this.doLeak();
            case 'boss-spit-hit':
                return this.doBossSpitHit();
            case 'toxic':
                return this.doToxic(Number(command.payload?.seconds ?? BALANCE.toxicDuration));
            case 'choose-upgrade':
                return this.doChooseUpgrade(String(command.payload?.key ?? ''));
            case 'restart':
                return this.doRestart();
            case 'buy-item':
                return this.doBuyItem(String(command.payload?.id ?? ''));
            case 'use-shield':
                return this.doUseShield();
            case 'research-buy':
                return this.doModuleBuy(String(command.payload?.key ?? ''));
            case 'debug-wave':
                return this.doDebugWave(Number(command.payload?.wave ?? 1));
            case 'debug-exp':
                return this.doDebugExp(Number(command.payload?.amount ?? 1));
            case 'debug-gold':
                return this.doDebugGold(Number(command.payload?.amount ?? 0));
            case 'debug-hp':
                return this.doDebugHp(Number(command.payload?.amount ?? BALANCE.startHp));
            case 'debug-kill':
                return this.doDebugKill();
            case 'debug-research':
                return this.doDebugResearch(Number(command.payload?.amount ?? 0));
            case 'debug-daily':
                return this.doDebugDaily(String(command.payload?.id ?? 'rich'));
            case 'debug-event':
                return this.doDebugEvent();
            case 'debug-unlock':
                return this.doDebugUnlock(Number(command.payload?.level ?? LEVELS.length));
            default:
                return FAIL(`未知操作：${command.type}`, 'UNKNOWN_COMMAND');
        }
    }

    /** 击杀：加分/经验/金币/COMBO/波次进度 */
    doKill(amount = 1, boss = false, gold = 0): ActionResult {
        if (this.gameOver || this.paused) return FAIL('当前不能结算击杀', 'BLOCKED');
        this.score += 1;
        this.combo += 1;
        this.comboTime = BALANCE.comboWindow;
        // 每日修饰 + 工坊模块：经验/金币倍率
        this.exp += Math.round(amount * this.daily.expMul * this.expGainMul);
        this.gold += Math.round(gold * this.daily.goldMul * this.goldGainMul);
        if (!boss) this.waveKills += 1;
        if (this.exp >= this.expNeed) {
            this.exp -= this.expNeed;
            this.level += 1;
            this.expNeed = this.nextExpNeed();
            this.rollChoices();
        }
        this.checkAchievements();
        this.checkWaveClear();
        return OK(`击杀 +1 · COMBO ×${this.combo}`);
    }

    /** BOSS 每次命中都同步血条；不进 waveKills（BOSS 不是普通怪） */
    doBossHit(damage = 1): ActionResult {
        if (this.gameOver || this.paused || this.bossHp <= 0) return FAIL('当前不能结算 BOSS 命中', 'BLOCKED');
        this.bossHp = Math.max(0, this.bossHp - Math.max(1, damage));
        this.checkWaveClear();
        return OK(`BOSS -${damage}`);
    }

    /** BOSS 被击破：累计计数 + 检查成就 */
    doBossKilled(): ActionResult {
        if (this.gameOver) return FAIL('游戏已结束', 'BLOCKED');
        this.bossesKilled += 1;
        this.checkAchievements();
        return OK(`累计击破 ${this.bossesKilled} 只领主`);
    }

    /** BOSS 掉落技能拾取：全场冰冻 或 狂暴射速 */
    doPickupSkill(id: string): ActionResult {
        if (this.gameOver) return FAIL('游戏已结束', 'BLOCKED');
        if (id === 'freeze-all') {
            this.freezeTime = BALANCE.skillFreezeAll;
            return OK('❄ 全场冰冻！');
        }
        if (id === 'rampage') {
            this.rampageTime = BALANCE.skillRampage;
            this.rampage = true;
            return OK('🔥 狂暴！射速 ×2');
        }
        return FAIL(`未知技能：${id}`, 'NO_SKILL');
    }

    /** 检查成就：新解锁则发科研点奖励 */
    private checkAchievements(): void {
        const ctx = { score: this.score, wave: this.wave, level: this.level, killsTotal: this.bossesKilled,
            endless: this.gameMode === 'endless' };
        for (const achievement of ACHIEVEMENTS) {
            if (this.achievements.includes(achievement.id)) continue;
            if (achievement.check(ctx)) {
                this.achievements.push(achievement.id);
                this.research += achievement.reward;
            }
        }
    }

    /** 今日修饰是否禁用商店 */
    get shopDisabled(): boolean { return this.daily.shopDisabled; }

    doLeak(): ActionResult {
        if (this.gameOver || this.paused) return FAIL('当前不能结算漏怪', 'BLOCKED');
        // 护盾道具：挡下一次漏怪
        if (this.shieldCharges > 0) {
            this.shieldCharges -= 1;
            return OK('护盾抵挡了一次漏怪！');
        }
        this.hp = Math.max(0, this.hp - this.trait.leakDamage);
        this.combo = 0;
        this.comboTime = 0;
        if (this.hp <= 0) {
            this.gameOver = true;
            this.paused = true;
            // 结算科研点：击杀/5 + 波次×2（跨局保留）
            const earned = Math.floor(this.score / BALANCE.researchKillDiv) + this.wave * BALANCE.researchWaveMul;
            this.research += earned;
            this.checkAchievements();
            return OK(`游戏结束 · 击杀 ${this.score} · 科研点 +${earned}`);
        }
        return OK(`漏怪！剩余生命 ${this.hp}`);
    }

    /**
     * BOSS 酸弹命中炮台：扣血 + 一段时间射速惩罚。
     *
     * 护盾只挡「漏怪」（僵尸走到炮台），不挡酸弹——否则 BOSS 的威胁
     * 又会被一个 40 金币的道具完全抹平。
     */
    doBossSpitHit(): ActionResult {
        if (this.gameOver || this.paused) return FAIL('当前不能结算 BOSS 酸弹', 'BLOCKED');
        if (this.freezeTime > 0) return FAIL('冰冻中 BOSS 无法攻击', 'FROZEN');
        this.hp = Math.max(0, this.hp - BALANCE.bossSpitDamage);
        this.toxicTime = Math.max(this.toxicTime, BALANCE.bossSpitToxic);
        this.combo = 0;
        this.comboTime = 0;
        if (this.hp <= 0) {
            this.gameOver = true;
            this.paused = true;
            const earned = Math.floor(this.score / BALANCE.researchKillDiv) + this.wave * BALANCE.researchWaveMul;
            this.research += earned;
            this.checkAchievements();
            return OK(`被酸弹击穿 · 科研点 +${earned}`);
        }
        return OK(`酸弹命中！剩余生命 ${this.hp}`);
    }

    /** 武器切换：0.6 秒冷却，机枪↔霰弹枪 */
    doSwitchWeapon(): ActionResult {
        if (this.gameOver || this.paused) return FAIL('当前不能切换武器', 'BLOCKED');
        if (this.switchCooldown > 0) return FAIL('换枪冷却中', 'COOLDOWN');
        this.weaponMode = this.weaponMode === 'machinegun' ? 'shotgun' : 'machinegun';
        this.switchCooldown = 0.6;
        return OK(`切换为 ${WEAPON_MODES[this.weaponMode].name}`);
    }

    /** 波间事件二选一：解析 effect 字符串应用效果 */
    doChooseEvent(id: string): ActionResult {
        if (!this.event || this.gameOver) return FAIL('当前没有事件', 'NO_EVENT');
        const choice = this.event.choices.find((c) => c.id === id);
        if (!choice) return FAIL('选项不存在', 'NO_CHOICE');
        const [key, value] = choice.effect.split(':');
        const n = Number(value);
        switch (key) {
            case 'gold': this.gold += n; break;
            case 'hp': this.hp = Math.min(this.startHp, this.hp + n); break;
            case 'exp': this.exp += n; break;
            case 'shield':
                this.shieldCharges = Math.min(this.shieldCapacity, this.shieldCharges + n);
                break;
            case 'weapon':
                if (value === 'damage+1') this.weapon.damage += 1;
                else if (value === 'rate*0.8') this.weapon.rate *= 0.8;
                break;
            default: return FAIL(`未知事件效果：${choice.effect}`, 'BAD_EFFECT');
        }
        this.event = null;
        return OK(`${choice.icon} ${choice.label} 已选择`);
    }

    doToxic(seconds: number): ActionResult {
        if (this.gameOver) return FAIL('游戏已结束', 'BLOCKED');
        this.toxicTime = Math.max(this.toxicTime, seconds);
        return OK('毒雾！射速下降');
    }

    doChooseUpgrade(key: string): ActionResult {
        if (!this.paused || this.gameOver) return FAIL('没有待选的升级', 'NO_CHOICE');
        const config = UPGRADES.find((upgrade) => upgrade.key === key);
        const choice = this.choices.find((item) => item.key === key);
        if (!config || !choice) return FAIL('升级不存在', 'NO_UPGRADE');
        this.applyUpgrade(config);
        this.levels[key] = (this.levels[key] ?? 0) + 1;
        this.choices = [];
        this.paused = false;
        this.checkWaveClear();
        return OK(`${config.name} 已强化`);
    }

    /** 波间商店：核弹（立即清屏，scene 执行）/ 护盾（存量）/ 冰冻（下次波开场冻 3 秒） */
    doBuyItem(id: string): ActionResult {
        if (this.gameOver) return FAIL('游戏已结束', 'BLOCKED');
        if (id === 'nuke') {
            if (this.gold < BALANCE.costNuke) return FAIL(`金币不足（需 ${BALANCE.costNuke}）`, 'NO_GOLD');
            this.gold -= BALANCE.costNuke;
            return OK('核弹已就绪');
        }
        if (id === 'shield') {
            if (this.gold < BALANCE.costShield) return FAIL(`金币不足（需 ${BALANCE.costShield}）`, 'NO_GOLD');
            this.gold -= BALANCE.costShield;
            if (this.shieldCharges >= this.shieldCapacity) {
                return FAIL(`护盾已满（上限 ${this.shieldCapacity}，工坊可扩容）`, 'SHIELD_FULL');
            }
            this.shieldCharges += 1;
            return OK(`护盾 +1（共 ${this.shieldCharges}）`);
        }
        if (id === 'freeze') {
            if (this.gold < BALANCE.costFreeze) return FAIL(`金币不足（需 ${BALANCE.costFreeze}）`, 'NO_GOLD');
            this.gold -= BALANCE.costFreeze;
            // 商店只在波间（waveBreak > 0）出现，此刻场上无怪。
            // 立即生效会在下一波开打前就烧掉大半时长，等于空买 → 改成下一波开场才冻。
            this.pendingFreeze = BALANCE.freezeDuration;
            return OK(`❄ 下波开场冰冻 ${BALANCE.freezeDuration} 秒`);
        }
        return FAIL(`未知道具：${id}`, 'NO_ITEM');
    }

    /** 首页工坊：花科研点购买**永久模块**（与局内三选一零重叠的底层规则强化） */
    doModuleBuy(key: string): ActionResult {
        const config = MODULES.find((m) => m.key === key);
        if (!config) return FAIL('模块不存在', 'NO_UPGRADE');
        const lv = this.modules[key] ?? 0;
        if (lv >= config.max) return FAIL('已达最高等级', 'MAX_LEVEL');
        const cost = moduleCost(lv);
        if (this.research < cost) return FAIL(`科研点不足（需 ${cost}）`, 'NO_RESEARCH');
        this.research -= cost;
        this.modules[key] = lv + 1;
        // 初始生命/护盾容量模块立即生效
        if (key === 'startLife' && !this.gameOver) this.hp = Math.min(this.startHp, this.hp + config.value);
        return OK(`${config.name} Lv.${lv + 1}`);
    }

    /** 兼容旧命令名：转发到模块购买 */
    doResearchBuy(key: string): ActionResult {
        return this.doModuleBuy(key);
    }

    /** 按 metaLevels 从零重建局内武器与等级（首页工坊购买后 / 重开时调用） */
    private applyMetaBuild(): void {
        this.weapon = { ...WEAPON_BASE };
        this.levels = {};
        // 工坊「枪管校准」：开局基础伤害 +1/级
        this.weapon.damage += Math.round(this.moduleValue('startDamage'));
        for (const config of UPGRADES) {
            const lv = Math.min(config.max, this.metaLevels[config.key] ?? 0);
            for (let i = 0; i < lv; i += 1) {
                this.applyUpgrade(config);
                this.levels[config.key] = (this.levels[config.key] ?? 0) + 1;
            }
        }
    }

    doUseShield(): ActionResult {
        return this.shieldCharges > 0 ? OK(`护盾存量 ${this.shieldCharges}`) : FAIL('没有护盾', 'NO_SHIELD');
    }

    /** 首页选择模式开局：重置状态并设模式（含一次性通关奖励已并入胜利结算） */
    doBeginGame(mode: string, levelId = 1): ActionResult {
        if (mode !== 'levels' && mode !== 'endless') return FAIL(`未知模式：${mode}`, 'BAD_MODE');
        const def = levelDef(levelId);
        if (mode === 'levels' && def.id > this.unlockedLevel) return FAIL(`关卡 ${def.id} 未解锁`, 'LOCKED');
        this.doRestart();
        this.gameMode = mode;
        this.levelId = def.id;
        // 关卡特性：开局金币
        this.gold += levelTrait(def.trait).startGold;
        return OK(mode === 'levels' ? `第 ${def.id} 关 · ${def.name}（${levelTrait(def.trait).name}）：守住 ${def.waves} 波！` : '无尽模式：坚持到底！');
    }

    doRestart(): ActionResult {
        this.runId += 1;
        this.score = 0;
        this.hp = this.startHp;   // 工坊「装甲板」模块提高初始生命
        this.level = 1;
        this.exp = 0;
        this.expNeed = BALANCE.startExpNeed;
        this.combo = 0;
        this.comboTime = 0;
        this.weapon = { ...WEAPON_BASE };
        this.levels = {};
        this.applyMetaBuild();   // 首页工坊买的等级保留，局内临时升级清零
        this.choices = [];
        this.paused = false;
        this.gameOver = false;
        this.toxicTime = 0;
        this.gold = 0;
        this.freezeTime = 0;
        this.pendingFreeze = 0;
        this.shieldCharges = 0;
        this.rampageTime = 0;
        this.rampage = false;
        this.weaponMode = 'machinegun';
        this.switchCooldown = 0;
        this.victory = false;
        this.stars = 0;
        this.beginWave(1);
        return OK('重新开始');
    }

    /** 验收钩子：跳到指定波（UI 不暴露；verify 通过 window.__HW_TEST__ 调用） */
    doDebugWave(wave: number): ActionResult {
        if (wave < 1 || !Number.isFinite(wave)) return FAIL('波次非法', 'BAD_WAVE');
        this.choices = [];
        this.paused = false;
        this.gameOver = false;
        this.toxicTime = 0;
        this.beginWave(Math.floor(wave));
        return OK(`跳到 WAVE ${this.wave}`);
    }

    /** 验收钩子：直接加经验，稳定触发升级面板 */
    doDebugExp(amount: number): ActionResult {
        if (amount <= 0 || !Number.isFinite(amount)) return FAIL('经验非法', 'BAD_EXP');
        this.exp += amount;
        if (this.exp >= this.expNeed && !this.paused) {
            this.exp -= this.expNeed;
            this.level += 1;
            this.expNeed = this.nextExpNeed();
            this.rollChoices();
        }
        return OK(`EXP +${amount}`);
    }

    /** 验收钩子：设置金币，稳定测商店 */
    doDebugGold(amount: number): ActionResult {
        if (!Number.isFinite(amount) || amount < 0) return FAIL('金币非法', 'BAD_GOLD');
        this.gold = amount;
        return OK(`金币 = ${amount}`);
    }

    /** 验收钩子：直接杀死玩家（测 game-over → restart 清场用） */
    doDebugKill(): ActionResult {
        this.hp = 0;
        this.gameOver = true;
        this.paused = true;
        return OK('已杀死玩家');
    }

    /** 验收钩子：设置生命（verify 里被 BOSS 战打空后恢复用）；hp=1 以下会顺带复活 */
    doDebugHp(amount: number): ActionResult {
        if (!Number.isFinite(amount) || amount < 0) return FAIL('生命非法', 'BAD_HP');
        this.hp = Math.min(this.startHp, Math.max(1, Math.round(amount)));
        this.gameOver = false;
        this.paused = false;
        return OK(`生命 = ${this.hp}`);
    }

    /** 验收钩子：设置科研点，稳定测首页工坊 */
    doDebugResearch(amount: number): ActionResult {
        if (!Number.isFinite(amount) || amount < 0) return FAIL('科研点非法', 'BAD_RESEARCH');
        this.research = amount;
        return OK(`科研点 = ${amount}`);
    }

    /** 验收钩子：切换今日修饰，稳定测每日挑战 */
    doDebugDaily(id: string): ActionResult {
        const mod = DAILY_MODS.find((m) => m.id === id);
        if (!mod) return FAIL(`修饰不存在：${id}`, 'NO_MOD');
        this.daily = mod;
        return OK(`修饰 = ${mod.name}`);
    }

    /** 验收钩子：强制触发波间事件 */
    doDebugEvent(): ActionResult {
        if (this.gameOver) return FAIL('游戏已结束', 'BLOCKED');
        this.event = WAVE_EVENTS[Math.floor(Math.random() * WAVE_EVENTS.length)]!;
        this.waveBreak = BALANCE.waveBreak;
        return OK(`事件 = ${this.event.title}`);
    }

    /** 验收钩子：解锁到指定关（测关卡难度倍率/高阶 BOSS 血量用） */
    doDebugUnlock(levelId: number): ActionResult {
        if (!Number.isFinite(levelId)) return FAIL('关卡非法', 'BAD_LEVEL');
        this.unlockedLevel = Math.min(LEVELS.length, Math.max(1, Math.floor(levelId)));
        return OK(`已解锁到第 ${this.unlockedLevel} 关`);
    }

    private beginWave(wave: number): void {
        this.wave = wave;
        this.waveKills = 0;
        this.waveBreak = 0;
        this.bestWave = Math.max(this.bestWave, wave);
        this.event = null;
        // 波间商店买的冰冻：在开场这一波生效（而不是买东西时就开始烧时长）
        if (this.pendingFreeze > 0) {
            this.freezeTime = this.pendingFreeze;
            this.pendingFreeze = 0;
        }
        const config = waveConfig(wave);
        // BOSS 血量与小怪共用同一套「关卡难度 × 波次成长」基座（指数 0.85 稍慢跟进）
        const def = levelDef(this.levelId);
        this.bossHp = config.boss
            ? bossHpFor(wave, def.hpMul, this.gameMode === 'endless', this.gameMode === 'levels' ? def.waves : 0)
            : 0;
        this.bossMaxHp = this.bossHp;
    }

    private checkWaveClear(): void {
        if (!this.paused && !this.gameOver && this.waveBreak <= 0 && this.waveCleared) {
            // 关卡模式：通关本关全部波数（含末波 BOSS）即胜利
            if (this.gameMode === 'levels' && this.wave >= levelDef(this.levelId).waves) {
                this.victory = true;
                this.paused = true;
                this.stars = this.hp >= 5 ? 3 : this.hp >= 3 ? 2 : 1;
                const def = levelDef(this.levelId);
                const reward = this.stars * def.starReward;
                this.research += reward;
                // 记录最佳星级并解锁下一关
                this.levelStars[def.id] = Math.max(this.levelStars[def.id] ?? 0, this.stars);
                this.unlockedLevel = Math.min(LEVELS.length, Math.max(this.unlockedLevel, def.id + 1));
                this.checkAchievements();
                return;
            }
            this.waveBreak = BALANCE.waveBreak;
            // 波间事件：每波 30% 概率（BOSS 波必出，给额外决策点），同一波只 roll 一次
            if (this.eventRolledForWave !== this.wave) {
                this.eventRolledForWave = this.wave;
                const roll = Math.random();
                this.event = (roll < 0.3 || this.waveBoss)
                    ? WAVE_EVENTS[Math.floor(Math.random() * WAVE_EVENTS.length)]!
                    : null;
            }
        }
    }

    private applyUpgrade(config: UpgradeConfig): void {
        switch (config.key) {
            case 'rate': this.weapon.rate *= 0.8; break;
            case 'damage': this.weapon.damage += 1; break;
            case 'barrels': this.weapon.barrels += 1; break;
            case 'pierce': this.weapon.pierce += 1; break;
            case 'crit': this.weapon.crit += 0.12; break;
            case 'speed': this.weapon.speed *= 1.3; break;
            case 'shrapnel': this.weapon.shrapnel += 2; break;
            case 'magnet': this.weapon.magnet += 2.2; break;
            case 'knockback': this.weapon.knockback += 1; break;
            default: break;
        }
    }

    /**
     * 升级门槛：前 3 档手调（8 / 18 / 32），之后二次增长
     *   8 + 8·n + 1·n²（n = level-1）→ 41 / 56 / 73 / 93 / 113 …
     * 二次项保证「升一级要几波」稳定在 2~3 波，不会像复利那样后期十几波零升级。
     */
    private nextExpNeed(): number {
        const early = BALANCE.expNeedEarly[this.level - 1];
        if (early !== undefined) return early;
        const n = this.level - 1;
        return BALANCE.expNeedBase + BALANCE.expNeedLinear * n + BALANCE.expNeedQuad * n * n;
    }

    private rollChoices(): void {
        const pool = UPGRADES.filter((upgrade) => (this.levels[upgrade.key] ?? 0) < upgrade.max);
        for (let i = pool.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j]!, pool[i]!];
        }
        this.choices = pool.slice(0, 3).map((upgrade) => ({
            key: upgrade.key, icon: upgrade.icon, name: upgrade.name, desc: upgrade.desc,
            level: this.levels[upgrade.key] ?? 0, max: upgrade.max,
        }));
        this.paused = this.choices.length > 0;
    }

    toDict(): Record<string, unknown> {
        return {
            score: this.score,
            hp: this.hp,
            level: this.level,
            exp: this.exp,
            expNeed: this.expNeed,
            weapon: { ...this.weapon },
            levels: { ...this.levels },
            research: this.research,
            metaLevels: { ...this.metaLevels },
            modules: { ...this.modules },
            bestWave: this.bestWave,
            achievements: [...this.achievements],
            bossesKilled: this.bossesKilled,
            levelStars: { ...this.levelStars },
            unlockedLevel: this.unlockedLevel,
        };
    }

    static fromDict(data: Record<string, unknown>): HighwayState {
        const state = new HighwayState();
        state.score = Math.max(0, numberOr(data.score, 0));
        state.hp = Math.max(0, numberOr(data.hp, BALANCE.startHp));
        state.level = Math.max(1, numberOr(data.level, 1));
        state.exp = Math.max(0, numberOr(data.exp, 0));
        state.expNeed = Math.max(1, numberOr(data.expNeed, BALANCE.startExpNeed));
        const weapon = data.weapon;
        if (weapon && typeof weapon === 'object' && !Array.isArray(weapon)) {
            for (const key of Object.keys(WEAPON_BASE) as (keyof WeaponStats)[]) {
                state.weapon[key] = numberOr((weapon as Record<string, unknown>)[key], WEAPON_BASE[key]);
            }
        }
        const levels = data.levels;
        if (levels && typeof levels === 'object' && !Array.isArray(levels)) {
            for (const upgrade of UPGRADES) {
                state.levels[upgrade.key] = Math.max(0, numberOr((levels as Record<string, unknown>)[upgrade.key], 0));
            }
        }
        state.research = Math.max(0, numberOr(data.research, 0));
        const savedModules = data.modules;
        if (savedModules && typeof savedModules === 'object' && !Array.isArray(savedModules)) {
            for (const module of MODULES) {
                const lv = Math.min(module.max, Math.max(0, numberOr((savedModules as Record<string, unknown>)[module.key], 0)));
                state.modules[module.key] = lv;
            }
        }
        state.bestWave = Math.max(1, numberOr(data.bestWave, 1));
        state.unlockedLevel = Math.min(LEVELS.length, Math.max(1, numberOr(data.unlockedLevel, 1)));
        const savedLevelStars = data.levelStars;
        if (savedLevelStars && typeof savedLevelStars === 'object' && !Array.isArray(savedLevelStars)) {
            for (const def of LEVELS) {
                state.levelStars[def.id] = Math.max(0, Math.min(3, numberOr((savedLevelStars as Record<string, unknown>)[def.id], 0)));
            }
        }
        state.bossesKilled = Math.max(0, numberOr(data.bossesKilled, 0));
        const savedAchievements = data.achievements;
        if (Array.isArray(savedAchievements)) {
            const known = new Set(ACHIEVEMENTS.map((a) => a.id));
            state.achievements = savedAchievements.filter((id): id is string =>
                typeof id === 'string' && known.has(id));
        }
        const meta = data.metaLevels;
        if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
            for (const upgrade of UPGRADES) {
                state.metaLevels[upgrade.key] = Math.max(0, numberOr((meta as Record<string, unknown>)[upgrade.key], 0));
            }
        }
        state.applyMetaBuild();   // 读档后按元进度恢复局内初始武器
        return state;
    }
}

function numberOr(raw: unknown, fallback: number): number {
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}
