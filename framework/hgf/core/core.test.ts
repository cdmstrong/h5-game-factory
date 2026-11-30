import { describe, expect, it } from 'vitest';
import { OK, FAIL, combineResults } from './result';
import { formatDuration, formatNumber, formatPercent, formatRate, trimFloat } from './number-format';
import { Clock } from './clock';
import { SaveError, SAVE_VERSION, migrate, packSave, unpackSave } from './save';
import { TextGuard, normalize } from './text-guard';
import { findUntranslated, setLocale, t, tFormat } from './i18n';

describe('result', () => {
    it('OK / FAIL 结构正确', () => {
        expect(OK()).toEqual({ ok: true, msg: '' });
        expect(OK('done')).toEqual({ ok: true, msg: 'done' });
        expect(FAIL('bad', 'E1')).toEqual({ ok: false, msg: 'bad', code: 'E1' });
    });

    it('combineResults：任一失败即失败，消息合并', () => {
        expect(combineResults([OK('a'), FAIL('b'), OK('c')])).toEqual({ ok: false, msg: 'b' });
        expect(combineResults([OK('a'), OK('c')])).toEqual({ ok: true, msg: 'a；c' });
    });
});

describe('number-format', () => {
    it('trimFloat 去掉尾随 0', () => {
        expect(trimFloat(1.5)).toBe('1.5');
        expect(trimFloat(2)).toBe('2');
        expect(trimFloat(1.234, 2)).toBe('1.23');
    });

    it('中文万/亿', () => {
        expect(formatNumber(999)).toBe('999');
        expect(formatNumber(10000)).toBe('1万');
        expect(formatNumber(12345)).toBe('1.2万');
        expect(formatNumber(100000000)).toBe('1亿');
        expect(formatNumber(-15000)).toBe('-1.5万');
    });

    it('英文 K/M/B', () => {
        expect(formatNumber(999, 'en')).toBe('999');
        expect(formatNumber(1500, 'en')).toBe('1.5K');
        expect(formatNumber(2_500_000, 'en')).toBe('2.5M');
        expect(formatNumber(3_000_000_000, 'en')).toBe('3B');
    });

    it('非有限值返回占位', () => {
        expect(formatNumber(Number.NaN)).toBe('—');
        expect(formatNumber(Infinity)).toBe('—');
    });

    it('速率保留小数、不四舍五入成 0', () => {
        expect(formatRate(0.5)).toBe('0.5');
        expect(formatRate(0.25)).toBe('0.25');
        expect(formatRate(12.34)).toBe('12.3');
        expect(formatRate(150)).toBe('150');
    });

    it('百分比', () => {
        expect(formatPercent(0.256)).toBe('25.6%');
        expect(formatPercent(1)).toBe('100%');
    });

    it('时长', () => {
        expect(formatDuration(30)).toBe('1分钟');
        expect(formatDuration(3600)).toBe('1小时');
        expect(formatDuration(90000)).toBe('1天 1小时');
        expect(formatDuration(3600, 'en')).toBe('1h');
    });
});

describe('clock', () => {
    it('单帧被钳制在 50ms（切后台回来不会一次补几十步）', () => {
        const clock = new Clock({ secondsPerStep: 1 });

        // 传 5000ms 实际只累计 50ms —— 要用 20 次才凑满 1 秒
        for (let i = 0; i < 19; i += 1) clock.advance(5000);
        expect(clock.totalSteps).toBe(0);

        clock.advance(5000);
        expect(clock.totalSteps).toBe(1);
        expect(clock.totalSeconds).toBe(1);
    });

    it('累计不足一步不推进', () => {
        const clock = new Clock({ secondsPerStep: 1 });
        clock.advance(50);
        expect(clock.totalSteps).toBe(0);
        expect(clock.advance(0)).toBe(0);
        expect(clock.advance(-10)).toBe(0);
    });

    it('离线时长被钳制', () => {
        const clock = new Clock({ maxOfflineSeconds: 3600 });
        expect(clock.settleOffline(10_000_000, 9_000_000)).toBe(1000);
        expect(clock.settleOffline(20_000_000, 9_000_000)).toBe(3600);
    });

    it('离线时长为负/非法返回 0', () => {
        const clock = new Clock();
        expect(clock.settleOffline(1000, 2000)).toBe(0);
        expect(clock.settleOffline(Number.NaN, 1)).toBe(0);
    });
});

describe('save / migrate', () => {
    it('同版本直接返回', () => {
        const { applied } = migrate({ a: 1 }, SAVE_VERSION);
        expect(applied).toHaveLength(0);
    });

    it('缺迁移步骤时抛错，不静默', () => {
        expect(() => migrate({}, 0, 2, [])).toThrow(SaveError);
        expect(() => migrate({}, 0, 2, [])).toThrow(/缺少从 v0 升到 v1/);
    });

    it('版本高于当前游戏时抛错', () => {
        expect(() => migrate({}, 5, 1)).toThrow(/无法降级读取/);
    });

    it('迁移链按顺序执行', () => {
        const migrations = [
            { from: 0, to: 1, note: 'add b', migrate: (d: any) => ({ ...d, b: 2 }) },
            { from: 1, to: 2, note: 'rename a→c', migrate: (d: any) => { const { a, ...rest } = d; return { ...rest, c: a }; } },
        ];
        const { data, applied } = migrate({ a: 1 }, 0, 2, migrations);
        expect(data).toEqual({ b: 2, c: 1 });
        expect(applied).toHaveLength(2);
    });

    it('packSave / unpackSave 往返', () => {
        const packed = packSave({ coins: 5 }, 1000, SAVE_VERSION);
        const loaded = unpackSave(packed, (data: any) => ({ coins: data.coins as number }));
        expect(loaded.value).toEqual({ coins: 5 });
        expect(loaded.fromVersion).toBe(SAVE_VERSION);
        expect(loaded.fresh).toBe(false);
    });

    it('unpackSave 拒绝非对象', () => {
        expect(() => unpackSave(null, (d: any) => d)).toThrow(SaveError);
        expect(() => unpackSave('x', (d: any) => d)).toThrow(SaveError);
    });
});

describe('text-guard', () => {
    it('normalize：全角、零宽、同形字、大小写', () => {
        expect(normalize('ＦＵＣＫ')).toBe('fuck');
        expect(normalize('a​b')).toBe('ab');
        expect(normalize('а')).toBe('a'); // 西里尔 а
    });

    it('命名：长度限制', () => {
        const guard = new TextGuard({ minLength: 2, maxLength: 6 });
        expect(guard.checkName('a').ok).toBe(false);
        expect(guard.checkName('abcdefg').ok).toBe(false);
        expect(guard.checkName('abcdef').ok).toBe(true);
    });

    it('命名：命中词库拒绝', () => {
        const guard = new TextGuard();
        const result = guard.checkName('外挂小店');
        expect(result.ok).toBe(false);
        expect(result.hits.length).toBeGreaterThan(0);
    });

    it('命名：全角 f 开头的补字仍被识别', () => {
        const guard = new TextGuard();
        expect(guard.checkName('ｆｕｃｋ').ok).toBe(false);
    });

    it('内容：掩码而不是拒绝', () => {
        const guard = new TextGuard();
        const result = guard.mask('本店支持外挂');
        expect(result.ok).toBe(true);
        expect(result.text).not.toContain('外挂');
        expect(result.hits).toContain('外挂');
    });

    it('内容：干净文本原样返回', () => {
        const guard = new TextGuard();
        const result = guard.mask('新鲜水果');
        expect(result.text).toBe('新鲜水果');
        expect(result.hits).toHaveLength(0);
    });
});

describe('i18n', () => {
    it('键就是中文原文，漏翻降级为中文', () => {
        setLocale('zh');
        expect(t('经营')).toBe('经营');
        setLocale('en');
        expect(t('经营')).toBe('Business');
        expect(t('这条没翻')).toBe('这条没翻');
        setLocale('zh');
    });

    it('先翻模板再插值', () => {
        expect(tFormat('库存 %s 份', 'en', 12)).toBe('12 in stock');
        expect(tFormat('库存 %s 份', 'zh', 12)).toBe('库存 12 份');
    });

    it('findUntranslated 找出漏翻', () => {
        const missing = findUntranslated(['经营', '未翻译的新词'], 'en');
        expect(missing).toEqual(['未翻译的新词']);
    });
});
