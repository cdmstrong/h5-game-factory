// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { extractPayCode, isAdSupportPayload, LeyuanAds, LeyuanIap, normalizeAdResult } from './leyuan233';
import { RewardGate } from '../ads';
import { deliverOnce, IAP_RESULT, type DeliveryLedger } from '../iap';

// 真实 233 广告接口：MetaH5Ad.showAd(adType, callback)，status=4 才是奖励态。
// 内购接口：H5MetaApi.init(appKey, cpId) → login() → pay(payInfo)。

type Global = Record<string, unknown>;

function withAds(showAd: (adType: number, cb: (raw: unknown) => void) => void) {
    (window as unknown as Global).MetaH5Ad = { showAd };
}

function withIap(pay: (info: unknown) => Promise<unknown>) {
    (window as unknown as Global).H5MetaApi = {
        init: async () => undefined,
        login: async () => ({ uid: 'u1', sid: 's1' }),
        pay,
    };
}

afterEach(() => {
    delete (window as unknown as Global).MetaH5Ad;
    delete (window as unknown as Global).H5MetaApi;
});

describe('LeyuanAds · 真实 showAd 状态语义', () => {
    it('status=4 是奖励态 → completed', async () => {
        const ads = new LeyuanAds();
        withAds((_t, cb) => cb({ code: 0, status: 4 }));
        expect((await ads.showRewarded('r1')).outcome).toBe('completed');
    });

    it('过程态 0/3 不提前结算，等到 4 才 completed', async () => {
        const ads = new LeyuanAds();
        withAds((_t, cb) => {
            cb({ code: 0, status: 0 });
            cb({ code: 0, status: 3 });
            setTimeout(() => cb({ code: 0, status: 4 }), 10);
        });
        expect((await ads.showRewarded('r2')).outcome).toBe('completed');
    });

    it('回调是 JSON 字符串也能读 status', async () => {
        const ads = new LeyuanAds();
        withAds((_t, cb) => cb(JSON.stringify({ code: 0, status: 4 })));
        expect((await ads.showRewarded('r3')).outcome).toBe('completed');
    });

    it('status=5 → skipped', async () => {
        const ads = new LeyuanAds();
        withAds((_t, cb) => cb({ code: 0, status: 5 }));
        expect((await ads.showRewarded('r4')).outcome).toBe('skipped');
    });

    it('showAd 抛错 → failed', async () => {
        const ads = new LeyuanAds();
        withAds(() => { throw new Error('boom'); });
        expect((await ads.showRewarded('r5')).outcome).toBe('failed');
    });

    it('容器没预置 SDK 时 isAvailable=false（页面不画入口）', () => {
        const ads = new LeyuanAds();
        expect(ads.isAvailable()).toBe(false);
    });

    it('probe 读官方 { code: 0, data: 1 } → 支持（回归：data 是数字不是 status）', async () => {
        const ads = new LeyuanAds();
        (window as unknown as Global).MetaH5Ad = {
            showAd: () => undefined,
            isAdSupport: (_adType: number, cb: (raw: unknown) => void) =>
                cb({ adType: 1, code: 0, message: 'success', data: 1 }),
        };
        await expect(ads.probe()).resolves.toBe(true);
        expect(ads.getDiagnostics().probeResult).toBe(true);
    });

    it('probe 读 { code: 0, data: 0 } → 不支持', async () => {
        const ads = new LeyuanAds();
        (window as unknown as Global).MetaH5Ad = {
            showAd: () => undefined,
            isAdSupport: (_adType: number, cb: (raw: unknown) => void) => cb({ code: 0, data: 0 }),
        };
        await expect(ads.probe()).resolves.toBe(false);
    });

    it('RewardGate 幂等：同一请求重复 close 不重复发奖', () => {
        const gate = new RewardGate();
        let granted = 0;
        const grant = () => { granted += 1; };
        const first = { requestId: 'dup', outcome: 'completed' as const };
        expect(gate.claim(first, grant)).toBe(true);
        expect(gate.claim(first, grant)).toBe(false);
        expect(granted).toBe(1);
    });
});

describe('LeyuanIap · H5MetaApi + payInfo', () => {
    it('无 appKey/cpId → 不启用（普通网页/未配标识）', async () => {
        const iap = new LeyuanIap({ appKey: '', cpId: '' });
        expect(iap.isAvailable()).toBe(false);
        expect((await iap.purchase('cash_pack_small')).resultCode).toBe(8);
    });

    it('有标识但没注入商品 → 不下单（配置错误按失败）', async () => {
        withIap(async () => 0);
        const iap = new LeyuanIap({ appKey: 'ak', cpId: 'cp' });
        expect(iap.isAvailable()).toBe(true);
        const result = await iap.purchase('unknown');
        expect(result.resultCode).toBe(8);
    });

    it('pay 返回数字 0 → success，并按 productCode 填 payInfo', async () => {
        let captured: Record<string, unknown> | null = null;
        withIap(async (info) => {
            captured = info as Record<string, unknown>;
            return 0;
        });
        const iap = new LeyuanIap({ appKey: 'ak', cpId: 'cp' });
        iap.setCatalog([{ id: 'cash_pack_small', name: '一小笔应急现金', priceFen: 600 }]);

        const result = await iap.purchase('cash_pack_small');
        expect(result.resultCode).toBe(IAP_RESULT.success);
        expect(captured).toMatchObject({
            productCode: 'cash_pack_small',
            productName: '一小笔应急现金',
            price: 600,
        });
        expect(String(captured!.cpOrderId)).toContain('cash_pack_small');

        const ledger: DeliveryLedger = {};
        let granted = 0;
        const grant = () => { granted += 1; };
        expect(deliverOnce(ledger, result, grant)).toBe(true);
        expect(deliverOnce(ledger, result, grant)).toBe(false); // 同订单不重复发货
        expect(granted).toBe(1);
    });

    it('pay 返回 { code: 0 } → success', async () => {
        withIap(async () => ({ code: 0 }));
        const iap = new LeyuanIap({ appKey: 'ak', cpId: 'cp' });
        iap.setCatalog([{ id: 'p', name: 'P', priceFen: 100 }]);
        expect((await iap.purchase('p')).resultCode).toBe(0);
    });

    it('数字 10 → 取消、8 → 失败、未知/字符串 → 失败', async () => {
        const cases: Array<[unknown, number]> = [
            [10, 10],
            [8, 8],
            ['0', 8],   // 字符串一律未知
            [{ code: '0' }, 8],
            [99, 8],
            [{ success: true }, 8],
        ];
        for (const [raw, expected] of cases) {
            withIap(async () => raw);
            const iap = new LeyuanIap({ appKey: 'ak', cpId: 'cp' });
            iap.setCatalog([{ id: 'p', name: 'P', priceFen: 100 }]);
            expect((await iap.purchase('p')).resultCode, String(JSON.stringify(raw))).toBe(expected);
        }
    });

    it('pay 抛异常 → 超时码 9', async () => {
        withIap(async () => { throw new Error('container busy'); });
        const iap = new LeyuanIap({ appKey: 'ak', cpId: 'cp' });
        iap.setCatalog([{ id: 'p', name: 'P', priceFen: 100 }]);
        expect((await iap.purchase('p')).resultCode).toBe(9);
    });

    it('pay 返回 { response: "{\\"code\\":0}" } → success（真机桥外壳）', async () => {
        withIap(async () => ({ response: '{"code":0}' }));
        const iap = new LeyuanIap({ appKey: 'ak', cpId: 'cp' });
        iap.setCatalog([{ id: 'p', name: 'P', priceFen: 100 }]);
        expect((await iap.purchase('p')).resultCode).toBe(0);
    });
});

describe('Leyuan 官方回包结构', () => {
    it('isAdSupport { code: 0, data: 1 } → 支持', () => {
        expect(isAdSupportPayload({ adType: 1, code: 0, message: 'success', data: 1 })).toBe(true);
    });

    it('isAdSupport { code: 0, data: true } → 支持', () => {
        expect(isAdSupportPayload({ code: 0, data: true })).toBe(true);
    });

    it('isAdSupport response 外壳 → 支持', () => {
        expect(isAdSupportPayload({ response: '{"code":0,"data":1}' })).toBe(true);
    });

    it('isAdSupport { code: 0, data: 0 } → 不支持', () => {
        expect(isAdSupportPayload({ code: 0, data: 0 })).toBe(false);
    });

    it('showAd { data: { status: 4 } } → 奖励态', () => {
        const normalized = normalizeAdResult({ adType: 1, code: 0, data: { status: 4 } });
        expect(normalized.isRewarded).toBe(true);
    });

    it('showAd { data: 4 }（数字 data）→ 奖励态', () => {
        expect(normalizeAdResult({ code: 0, data: 4 }).isRewarded).toBe(true);
    });

    it('showAd 数字 4 → 奖励态', () => {
        expect(normalizeAdResult(4).isRewarded).toBe(true);
    });

    it('showAd response 外壳 → 奖励态', () => {
        const normalized = normalizeAdResult({ response: '{"code":0,"data":{"status":4}}' });
        expect(normalized.isRewarded).toBe(true);
    });

    it('showAd data.status=0/3 → 过程态，不奖励', () => {
        expect(normalizeAdResult({ code: 0, data: { status: 0 } }).isRewarded).toBe(false);
        expect(normalizeAdResult({ code: 0, data: { status: 3 } }).isRewarded).toBe(false);
    });

    it('extractPayCode 字符串 "0" 仍按未知 → 8', () => {
        expect(extractPayCode('0')).toBe(8);
        expect(extractPayCode({ code: '0' })).toBe(8);
    });
});
