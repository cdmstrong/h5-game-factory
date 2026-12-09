// @vitest-environment jsdom
// 根 vitest 的默认环境是 node，而这个 provider 靠 `window.tap` 判断可用性，
// 必须显式声明 jsdom（leyuan233.test.ts 同样处理）。
import { describe, expect, it, vi } from 'vitest';
import { TapTapAds } from './taptap';

type TapAdMock = {
    load: ReturnType<typeof vi.fn>;
    show: ReturnType<typeof vi.fn>;
    onClose: ReturnType<typeof vi.fn>;
    close?: (result: unknown) => void;
};

function installTap(create: (options: { adUnitId: string }) => TapAdMock | null): void {
    Object.defineProperty(window, 'tap', {
        configurable: true,
        value: { createRewardedVideoAd: vi.fn(create) },
    });
}

function createAd(overrides: Partial<TapAdMock> = {}): TapAdMock {
    const ad: TapAdMock = {
        load: vi.fn(() => Promise.resolve()),
        show: vi.fn(() => Promise.resolve()),
        onClose: vi.fn((cb: (result: unknown) => void) => { ad.close = cb; }),
        ...overrides,
    };
    return ad;
}

describe('TapTapAds', () => {
    it('没有 window.tap 时不可用', () => {
        Object.defineProperty(window, 'tap', { configurable: true, value: undefined });
        const ads = new TapTapAds({ adUnitId: '1065042' });
        expect(ads.isAvailable()).toBe(false);
    });

    it('createRewardedVideoAd 拿到广告位 ID，看完才 completed', async () => {
        const ad = createAd();
        const create = vi.fn(() => ad);
        installTap(create);
        const ads = new TapTapAds({ adUnitId: '1065042' });

        expect(ads.isAvailable()).toBe(true);
        const pending = ads.showRewarded('req-1');
        await Promise.resolve();
        expect(create).toHaveBeenCalledWith({ adUnitId: '1065042' });
        ad.close?.({ isEnded: true });
        await expect(pending).resolves.toMatchObject({ requestId: 'req-1', outcome: 'completed' });
    });

    it('中途关闭是 skipped', async () => {
        const ad = createAd();
        installTap(() => ad);
        const ads = new TapTapAds({ adUnitId: '1065042' });
        const pending = ads.showRewarded('req-2');
        await Promise.resolve();
        ad.close?.({ isEnded: false });
        await expect(pending).resolves.toMatchObject({ outcome: 'skipped' });
    });

    it('show 失败后 load+show 重试一次', async () => {
        const show = vi.fn()
            .mockRejectedValueOnce(new Error('show failed'))
            .mockResolvedValueOnce(undefined);
        const ad = createAd({ show });
        installTap(() => ad);
        const ads = new TapTapAds({ adUnitId: '1065042' });
        const pending = ads.showRewarded('req-3');
        // 重试链是 Promise.resolve().then(show).catch(load→show)，
        // 固定 await 两次不足以走完 catch 里再套的 load().then(show)，
        // 用 waitFor 等它真的被调用两次，避免写死微任务层数。
        await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(2));
        ad.close?.({ isEnded: true });
        await expect(pending).resolves.toMatchObject({ outcome: 'completed' });
    });

    it('show 两次都失败回 failed', async () => {
        const ad = createAd({ show: vi.fn(() => Promise.reject(new Error('nope'))) });
        installTap(() => ad);
        const ads = new TapTapAds({ adUnitId: '1065042' });
        await expect(ads.showRewarded('req-4')).resolves.toMatchObject({ outcome: 'failed' });
    });
});
