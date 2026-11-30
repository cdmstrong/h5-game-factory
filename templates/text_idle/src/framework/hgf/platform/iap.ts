/**
 * 内购 Port。
 *
 * 铁律（写进 AGENTS.md）：
 *   - 只看 `resultCode`（0 成功 / 8 失败 / 9 超时 / 10 取消），
 *     **不看 SDK 顶层的 code**——那只代表"调用成功"
 *   - 发货按订单号幂等，台账独立于存档
 *   - 非内购渠道必须放开付费锁，否则那批玩家永远玩不到完整内容
 */

export type IapResultCode = 0 | 8 | 9 | 10;

export const IAP_RESULT = {
    success: 0,
    failed: 8,
    timeout: 9,
    cancelled: 10,
} as const;

export type IapResult = {
    orderId: string;
    productId: string;
    resultCode: IapResultCode;
    raw?: unknown;
};

export type Product = {
    id: string;
    /** 展示价，按渠道给的文案展示，不要自己算 */
    priceLabel: string;
};

export interface IapPort {
    /** 当前渠道是否支持内购；false 时所有付费内容必须免费 */
    isAvailable(): boolean;
    listProducts(): Promise<Product[]>;
    purchase(productId: string): Promise<IapResult>;
}

/** 发货台账：订单号 → 已发 */
export type DeliveryLedger = Record<string, { productId: string; at: number }>;

/**
 * 幂等发货。
 *
 * @returns 是否真的发了货（重复订单 / 非成功码都返回 false）
 */
export function deliverOnce(
    ledger: DeliveryLedger,
    result: IapResult,
    grant: () => void,
    nowMs: number = Date.now(),
): boolean {
    if (result.resultCode !== IAP_RESULT.success) return false;
    if (ledger[result.orderId]) return false;
    ledger[result.orderId] = { productId: result.productId, at: nowMs };
    grant();
    return true;
}

/**
 * 付费锁判断。
 *
 * 非内购渠道必须返回 true（全部解锁），否则 iOS 这类不支持渠道的玩家会被挡在门外。
 */
export function isUnlocked(iap: IapPort, owned: ReadonlySet<string>, productId: string): boolean {
    if (!iap.isAvailable()) return true;
    return owned.has(productId);
}

/** 开发/测试用 */
export class MockIap implements IapPort {
    private counter = 0;
    constructor(private readonly code: IapResultCode = IAP_RESULT.success) {}
    isAvailable(): boolean {
        return true;
    }
    async listProducts(): Promise<Product[]> {
        return [{ id: 'full_unlock', priceLabel: '¥6.00' }];
    }
    async purchase(productId: string): Promise<IapResult> {
        this.counter += 1;
        return { orderId: `mock-order-${this.counter}`, productId, resultCode: this.code, raw: { mock: true } };
    }
}

/** 渠道不支持内购时使用 */
export class NoIap implements IapPort {
    isAvailable(): boolean {
        return false;
    }
    async listProducts(): Promise<Product[]> {
        return [];
    }
    async purchase(productId: string): Promise<IapResult> {
        return { orderId: '', productId, resultCode: IAP_RESULT.failed };
    }
}
