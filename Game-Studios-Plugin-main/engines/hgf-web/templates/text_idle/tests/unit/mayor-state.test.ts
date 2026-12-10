import { describe, expect, it, vi, afterEach } from 'vitest';
import { MayorState } from '../../src/game/domain/mayor-state';
import { BALANCE, CITY_LEVELS, POLICIES, findPolicy, validateConfig } from '../../src/game/data/game-data';

afterEach(() => {
    vi.restoreAllMocks();
});

describe('配置表', () => {
    it('自身一致（互斥对称、门槛合法）', () => {
        expect(validateConfig()).toEqual([]);
    });
});

describe('MayorState · 初始', () => {
    it('初始财政、民意、等级', () => {
        const state = new MayorState();
        expect(state.coins).toBe(BALANCE.startCoins);
        expect(state.approval).toBe(BALANCE.startApproval);
        expect(state.level).toBe(1);
        expect(state.elapsedMonths).toBe(0);
    });

    it('第一个月是 1 年 1 月', () => {
        const state = new MayorState();
        state.tick(1);
        expect(state.year).toBe(1);
        expect(state.monthOfYear).toBe(1);
    });

    it('第 13 个月进入第 2 年', () => {
        const state = new MayorState();
        state.tick(13);
        expect(state.year).toBe(2);
        expect(state.monthOfYear).toBe(1);
    });
});

describe('MayorState · 月度结算', () => {
    it('无政策时：收税、民意自然回落（首月有就职演讲 +5）', () => {
        const state = new MayorState();
        state.firedEvents = new Set(['first_month']); // 排除 once 事件干扰
        // 随机事件会改 coins（暴雨内涝 -3），不压住 Math.random 这条断言就是 flaky 的
        vi.spyOn(Math, 'random').mockReturnValue(0.99);
        const before = state.coins;
        const approvalBefore = state.approval;

        state.tick(1);
        expect(state.coins).toBe(before + BALANCE.baseTaxPerMonth);
        expect(state.approval).toBe(approvalBefore - BALANCE.approvalDecay);
    });

    it('人口增长提高税收', () => {
        const state = new MayorState();
        state.totalGrowth = 100; // 10 档 × 2 万
        expect(state.baseTax).toBe(BALANCE.baseTaxPerMonth + 20);
    });

    it('政策生效：减税掉钱涨民意', () => {
        const state = new MayorState();
        state.firedEvents = new Set(['first_month']);
        vi.spyOn(Math, 'random').mockReturnValue(0.99); // 排除随机事件
        state.doEnact('tax_cut');
        const before = state.coins;
        const approvalBefore = state.approval;

        state.tick(1);
        // 税收 8 + 政策 -4 = 净 4
        expect(state.coins).toBe(before + BALANCE.baseTaxPerMonth - 4);
        // 回落 -1 + 政策 +3
        expect(state.approval).toBe(approvalBefore + 2);
    });

    it('民意低于门槛时政策失效（不产生效果但会有警告）', () => {
        const state = new MayorState();
        state.doEnact('austerity'); // minApproval 20
        state.approval = 10;
        // 同上：暴雨内涝（chance 0.08）会扣 3 万，必须压住随机源
        vi.spyOn(Math, 'random').mockReturnValue(0.99);
        const coinsBefore = state.coins;

        state.tick(1);
        // 紧缩 +5 没生效
        expect(state.coins).toBe(coinsBefore + BALANCE.baseTaxPerMonth);
        expect(state.diary.some((e) => e.kind === 'warning')).toBe(true);
    });
});

describe('MayorState · 施政', () => {
    it('花钱实施政策', () => {
        const state = new MayorState();
        const metro = findPolicy('metro')!;
        const before = state.coins;

        const result = state.doEnact('metro');
        expect(result.ok).toBe(true);
        expect(state.coins).toBe(before - metro.cost);
        expect(state.activePolicies.has('metro')).toBe(true);
    });

    it('财政不足不能实施', () => {
        const state = new MayorState();
        state.coins = 5;
        expect(state.doEnact('metro').code).toBe('LOCKED');
    });

    it('互斥政策不能同时实施', () => {
        const state = new MayorState();
        expect(state.doEnact('welfare').ok).toBe(true);
        expect(state.doEnact('austerity').code).toBe('LOCKED');
    });

    it('等级门槛', () => {
        const state = new MayorState();
        state.coins = 1e6;
        expect(state.doEnact('tourism').code).toBe('LOCKED'); // 需要 2 级
        state.level = 2;
        expect(state.doEnact('tourism').ok).toBe(true);
    });

    it('撤销政策停止持续效果', () => {
        const state = new MayorState();
        state.doEnact('welfare');
        expect(state.doRepeal('welfare').ok).toBe(true);
        expect(state.activePolicies.has('welfare')).toBe(false);
        expect(state.doRepeal('welfare').code).toBe('NOT_ACTIVE');
    });
});

describe('MayorState · 升级', () => {
    it('累计建设达到门槛晋升', () => {
        const state = new MayorState();
        state.totalGrowth = BALANCE.levelUpGrowth[0];
        const events = state.tick(1).events;
        expect(state.level).toBe(2);
        expect(events.some((e) => e.type === 'message' && e.text.includes('晋升'))).toBe(true);
    });

    it('升到最高级触发传奇结局', () => {
        const state = new MayorState();
        state.totalGrowth = BALANCE.levelUpGrowth[CITY_LEVELS.length - 2];
        state.level = CITY_LEVELS.length - 1;
        state.tick(1);
        expect(state.level).toBe(CITY_LEVELS.length);
        expect(state.gameOver?.reason).toBe('legend');
    });

    it('结局后 tick 不再推进', () => {
        const state = new MayorState();
        state.totalGrowth = BALANCE.levelUpGrowth[CITY_LEVELS.length - 2];
        state.level = CITY_LEVELS.length - 1;
        state.tick(1);
        expect(state.gameOver).not.toBeNull();

        const months = state.elapsedMonths;
        state.tick(10);
        expect(state.elapsedMonths).toBe(months);
    });
});

describe('MayorState · 弹劾', () => {
    it('连续低民意 3 个月被弹劾', () => {
        const state = new MayorState();
        state.approval = 10;
        state.tick(3);
        expect(state.gameOver?.reason).toBe('impeached');
    });

    it('民意回升会重置计数', () => {
        const state = new MayorState();
        state.approval = 10;
        state.tick(2);
        expect(state.lowApprovalStreak).toBe(2);
        state.approval = 60;
        state.tick(1);
        expect(state.lowApprovalStreak).toBe(0);
    });
});

describe('MayorState · 事件', () => {
    it('once 事件同一档内只触发一次', () => {
        const state = new MayorState();
        state.tick(3);
        expect(state.firedEvents.has('first_month')).toBe(true);
        // 三个月里就职演讲只出现一次（标题只出现在一条日记里）
        const entries = state.diary.filter((e) => e.text.includes('【就职演讲】'));
        expect(entries).toHaveLength(1);
    });

    it('新档从零开始（once 事件可以再次触发）', () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.01); // 保证无 chance 事件干扰
        const state = new MayorState();
        state.tick(1);
        expect(state.diary.some((e) => e.text.includes('【就职演讲】'))).toBe(true);

        const fresh = new MayorState();
        expect(fresh.firedEvents.size).toBe(0);
    });

    it('概率事件受 chance 控制（确定性测试用 mock）', () => {
        const state = new MayorState();
        state.firedEvents = new Set(['first_month']);
        vi.spyOn(Math, 'random').mockReturnValue(0.99); // 高于 0.08，暴雨不触发
        const before = state.diary.filter((e) => e.kind === 'event').length;
        state.tick(1);
        expect(state.diary.filter((e) => e.kind === 'event').length).toBe(before);
    });

    it('概率命中时事件入日记', () => {
        const state = new MayorState();
        state.firedEvents = new Set(['first_month']);
        vi.spyOn(Math, 'random').mockReturnValue(0.01);
        state.tick(1);
        expect(state.diary.some((e) => e.kind === 'event')).toBe(true);
    });
});

describe('MayorState · 日记', () => {
    it('每月一条月报', () => {
        const state = new MayorState();
        state.tick(3);
        expect(state.diary.filter((e) => e.kind === 'monthly')).toHaveLength(3);
    });

    it('实施政策有记录', () => {
        const state = new MayorState();
        state.doEnact('tax_cut');
        expect(state.diary.some((e) => e.kind === 'policy' && e.text.includes('减税惠民'))).toBe(true);
    });
});

describe('MayorState · 快照', () => {
    it('包含政策列表与锁定原因', () => {
        const state = new MayorState();
        state.doEnact('welfare');
        const snapshot = state.toSnapshot();

        const welfare = snapshot.policies.find((p) => p.id === 'welfare')!;
        expect(welfare.active).toBe(true);

        const austerity = snapshot.policies.find((p) => p.id === 'austerity')!;
        expect(austerity.locked).toBe(true);
        expect(austerity.lockReason).toContain('互斥');
    });

    it('日记最多保留 40 条给 UI', () => {
        const state = new MayorState();
        state.tick(50);
        expect(state.toSnapshot().diary.length).toBeLessThanOrEqual(40);
    });
});

describe('MayorState · 存档', () => {
    it('toDict / fromDict 往返', () => {
        const state = new MayorState();
        state.coins = 999;
        state.approval = 75;
        state.level = 3;
        state.elapsedMonths = 30;
        state.doEnact('metro');
        state.doEnact('tax_cut');

        const spent = findPolicy('metro')!.cost + findPolicy('tax_cut')!.cost;
        const restored = MayorState.fromDict(state.toDict());
        expect(restored.coins).toBe(999 - spent);
        expect(restored.approval).toBe(75);
        expect(restored.level).toBe(3);
        expect(restored.elapsedMonths).toBe(30);
        expect(restored.activePolicies.has('metro')).toBe(true);
        expect(restored.activePolicies.has('tax_cut')).toBe(true);
    });

    it('非法政策 id 被过滤', () => {
        const restored = MayorState.fromDict({ activePolicies: ['metro', 'hacked'] });
        expect(restored.activePolicies.has('metro')).toBe(true);
        expect(restored.activePolicies.has('hacked')).toBe(false);
    });

    it('缺字段用默认值', () => {
        const restored = MayorState.fromDict({});
        expect(restored.coins).toBe(BALANCE.startCoins);
        expect(restored.level).toBe(1);
    });

    it('等级钳制', () => {
        const restored = MayorState.fromDict({ level: 999 });
        expect(restored.level).toBe(CITY_LEVELS.length);
    });
});

describe('MayorState · 命令', () => {
    it('enact / repeal 透传', () => {
        const state = new MayorState();
        expect(state.execute({ type: 'enact', payload: { id: 'tax_cut' } }).ok).toBe(true);
        expect(state.execute({ type: 'repeal', payload: { id: 'tax_cut' } }).ok).toBe(true);
        expect(state.execute({ type: 'nope' }).code).toBe('UNKNOWN_COMMAND');
    });
});

describe('MayorState · 全部政策清单', () => {
    it('每个政策都能被实施（在合适条件下）', () => {
        const state = new MayorState();
        state.coins = 1e6;
        state.level = 3;
        for (const policy of POLICIES) {
            // 互斥的先撤销
            for (const other of policy.conflictsWith ?? []) state.doRepeal(other);
            expect(state.doEnact(policy.id).ok).toBe(true);
            state.doRepeal(policy.id);
        }
    });
});
