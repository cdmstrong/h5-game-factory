import { describe, expect, it } from 'vitest';
import { MemoryStorage } from './storage';
import { SaveService, SAVE_KEYS } from './save-service';
import { IAP_RESULT, deliverOnce, isUnlocked, MockIap, NoIap, type DeliveryLedger } from './iap';
import { MockAds, NoAds, RewardGate, consumeToday, remainingToday, todayKey } from './ads';

function makeSave(now = 1000) {
    const storage = new MemoryStorage();
    const service = new SaveService({ storage, now: () => now });
    return { storage, service };
}

describe('SaveService', () => {
    it('没有数据时返回 null', async () => {
        const { service } = makeSave();
        expect(await service.load((d) => d)).toBeNull();
    });

    it('存 → 读往返', async () => {
        const { service } = makeSave();
        await service.save({ coins: 42 });
        const loaded = await service.load((d) => ({ coins: d.coins as number }));
        expect(loaded?.value).toEqual({ coins: 42 });
    });

    it('四个存档键互相正交：清档不动权益', async () => {
        const { service, storage } = makeSave();
        await service.save({ coins: 42 });
        await storage.write(SAVE_KEYS.entitlements, { full_unlock: true });

        await service.erase(SAVE_KEYS.save);
        expect(await storage.read(SAVE_KEYS.save)).toBeNull();
        expect(await storage.read(SAVE_KEYS.entitlements)).toEqual({ full_unlock: true });
    });

    it('迁移失败时把原始数据另存，不静默新开档', async () => {
        const storage = new MemoryStorage();
        // 写一个 v0 的档，但迁移表里没有 v0→v1
        await storage.write(SAVE_KEYS.save, { version: 0, savedAt: 1, data: { legacy: true } });
        const service = new SaveService({ storage, migrations: [], version: 1, now: () => 777 });

        await expect(service.load((d) => d)).rejects.toThrow(/缺少从 v0 升到 v1/);
        // 原始数据被备份
        const backup = await storage.read<{ data: unknown }>(`${SAVE_KEYS.save}.broken-777`);
        expect(backup?.data).toEqual({ legacy: true });
    });

    it('存档损坏（非对象）也走备份路径', async () => {
        const storage = new MemoryStorage();
        await storage.write(SAVE_KEYS.save, 'not-an-object');
        const service = new SaveService({ storage, now: () => 5 });
        await expect(service.load((d) => d)).rejects.toThrow();
    });

    it('eraseAll 清掉全部四个键', async () => {
        const { service, storage } = makeSave();
        for (const key of Object.values(SAVE_KEYS)) await storage.write(key, { x: 1 });
        await service.eraseAll();
        for (const key of Object.values(SAVE_KEYS)) {
            expect(await storage.read(key)).toBeNull();
        }
    });
});

describe('广告', () => {
    it('RewardGate 按 requestId 幂等', () => {
        const gate = new RewardGate();
        let granted = 0;
        const grant = () => {
            granted += 1;
        };

        const result = { requestId: 'req-1', outcome: 'completed' as const };
        expect(gate.claim(result, grant)).toBe(true);
        expect(gate.claim(result, grant)).toBe(false); // 同一个 id 不再发
        expect(granted).toBe(1);
    });

    it('RewardGate 不认非 completed 结果', () => {
        const gate = new RewardGate();
        let granted = 0;
        for (const outcome of ['skipped', 'failed', 'unavailable', 'timeout'] as const) {
            expect(gate.claim({ requestId: `r-${outcome}`, outcome }, () => (granted += 1))).toBe(false);
        }
        expect(granted).toBe(0);
    });

    it('每日次数限制按本地日期归零', () => {
        const limits = {};
        const day1 = new Date(2026, 0, 1, 10).getTime();
        const day2 = new Date(2026, 0, 2, 10).getTime();

        expect(todayKey(day1)).toBe('2026-01-01');
        expect(consumeToday(limits, 'adCoin', 2, day1)).toBe(true);
        expect(consumeToday(limits, 'adCoin', 2, day1)).toBe(true);
        expect(consumeToday(limits, 'adCoin', 2, day1)).toBe(false); // 当天用完
        expect(remainingToday(limits, 'adCoin', 2, day1)).toBe(0);

        // 第二天重置
        expect(remainingToday(limits, 'adCoin', 2, day2)).toBe(2);
        expect(consumeToday(limits, 'adCoin', 2, day2)).toBe(true);
    });

    it('MockAds / NoAds 的可用性', async () => {
        expect(new MockAds().isAvailable()).toBe(true);
        expect(new NoAds().isAvailable()).toBe(false);
        expect((await new NoAds().showRewarded('x')).outcome).toBe('unavailable');
        expect((await new MockAds().showRewarded('x')).outcome).toBe('completed');
    });
});

describe('内购', () => {
    it('只看 resultCode，不看顶层 code', () => {
        const ledger: DeliveryLedger = {};
        let granted = 0;
        const grant = () => {
            granted += 1;
        };

        // 顶层看起来成功，但 resultCode 是 8 —— 不能发货
        const bad = { orderId: 'o1', productId: 'p', resultCode: IAP_RESULT.failed, raw: { code: 200 } };
        expect(deliverOnce(ledger, bad, grant)).toBe(false);
        expect(granted).toBe(0);

        const good = { orderId: 'o2', productId: 'p', resultCode: IAP_RESULT.success, raw: { code: 200 } };
        expect(deliverOnce(ledger, good, grant)).toBe(true);
        expect(granted).toBe(1);
    });

    it('同一订单号只发一次', () => {
        const ledger: DeliveryLedger = {};
        let granted = 0;
        const grant = () => {
            granted += 1;
        };
        const result = { orderId: 'dup', productId: 'p', resultCode: IAP_RESULT.success } as const;

        expect(deliverOnce(ledger, result, grant)).toBe(true);
        expect(deliverOnce(ledger, result, grant)).toBe(false);
        expect(granted).toBe(1);
    });

    it('取消 / 超时都不发货', () => {
        const ledger: DeliveryLedger = {};
        for (const code of [IAP_RESULT.cancelled, IAP_RESULT.timeout] as const) {
            expect(deliverOnce(ledger, { orderId: `o-${code}`, productId: 'p', resultCode: code }, () => {})).toBe(false);
        }
    });

    it('非内购渠道必须放开付费锁', () => {
        const noIap = new NoIap();
        expect(isUnlocked(noIap, new Set(), 'full_unlock')).toBe(true);

        const mock = new MockIap();
        expect(isUnlocked(mock, new Set(), 'full_unlock')).toBe(false);
        expect(isUnlocked(mock, new Set(['full_unlock']), 'full_unlock')).toBe(true);
    });

    it('MockIap 每单号唯一', async () => {
        const iap = new MockIap();
        const a = await iap.purchase('p');
        const b = await iap.purchase('p');
        expect(a.orderId).not.toBe(b.orderId);
    });
});
