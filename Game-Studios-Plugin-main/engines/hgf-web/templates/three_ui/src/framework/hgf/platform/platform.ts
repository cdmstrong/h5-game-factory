/**
 * 平台聚合：把各渠道的 Port 收成一个对象。
 *
 * 纪律：业务层只依赖这个聚合，不直接依赖某个渠道实现。
 * 换渠道 = 换这一层，domain/app 一行不用改。
 */

import type { AdsPort } from './ads';
import type { IapPort } from './iap';
import type { StoragePort } from './storage';

export type PlatformName = 'browser' | 'taptap' | 'leyuan233' | 'mock';

export type Platform = {
    name: PlatformName;
    storage: StoragePort;
    ads: AdsPort;
    iap: IapPort;
    /** 实际可用的屏幕区域（刘海屏/底部指示条） */
    safeArea?: {
        top: number;
        right: number;
        bottom: number;
        left: number;
    };
};

/**
 * 读取 CSS 安全区。
 * 在非浏览器环境中返回全 0，避免业务层做 null 判断。
 */
export function readSafeArea(): { top: number; right: number; bottom: number; left: number } {
    if (typeof window === 'undefined' || typeof getComputedStyle !== 'function') {
        return { top: 0, right: 0, bottom: 0, left: 0 };
    }
    const style = getComputedStyle(document.documentElement);
    const read = (name: string): number => {
        const raw = style.getPropertyValue(name).trim();
        const value = Number.parseFloat(raw);
        return Number.isFinite(value) ? value : 0;
    };
    return {
        top: read('env(safe-area-inset-top)'),
        right: read('env(safe-area-inset-right)'),
        bottom: read('env(safe-area-inset-bottom)'),
        left: read('env(safe-area-inset-left)'),
    };
}

export type BuildPlatformOptions = {
    name?: PlatformName;
    storage: StoragePort;
    ads: AdsPort;
    iap: IapPort;
};

export function buildPlatform(options: BuildPlatformOptions): Platform {
    return {
        name: options.name ?? 'browser',
        storage: options.storage,
        ads: options.ads,
        iap: options.iap,
        safeArea: readSafeArea(),
    };
}
