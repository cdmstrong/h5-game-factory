/**
 * 统一的动作返回值。
 *
 * 域层每个 `do_*` / `execute` 都返回它；UI 只负责展示 `msg`，
 * 不再自己拼"成功/失败"文案。
 */
export type ActionResult = {
    ok: boolean;
    /** 给玩家看的文案，空串表示不提示 */
    msg: string;
    /** 业务层的错误码，便于测试断言；成功时为 undefined */
    code?: string;
};

export const OK = (msg = ''): ActionResult => ({ ok: true, msg });

export const FAIL = (msg: string, code?: string): ActionResult => ({ ok: false, msg, ...(code ? { code } : {}) });

export function isOk(result: ActionResult): boolean {
    return result.ok;
}

/** 合并一串动作结果：任一失败即失败，消息拼起来。 */
export function combineResults(results: readonly ActionResult[]): ActionResult {
    const failed = results.filter((r) => !r.ok);
    if (failed.length > 0) {
        return { ok: false, msg: failed.map((r) => r.msg).filter(Boolean).join('；') };
    }
    return { ok: true, msg: results.map((r) => r.msg).filter(Boolean).join('；') };
}
