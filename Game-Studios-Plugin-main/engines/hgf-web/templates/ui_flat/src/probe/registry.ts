/**
 * 极简 probe 记录器：与 Spike A/B 中的同名模块保持一致，
 * 模板里也要有，否则 smoke 无法记录子步骤结果。
 */
export type ProbeResult = { name: string; ok: boolean; detail: string };

const results: ProbeResult[] = [];

export const probe = {
    pass(name: string, detail = 'ok'): void {
        results.push({ name, ok: true, detail });
        console.log(`[ui-flat] ✅ ${name} · ${detail}`);
    },
    fail(name: string, detail: string): void {
        results.push({ name, ok: false, detail });
        console.log(`[ui-flat] ❌ ${name} · ${detail}`);
    },
    run(name: string, fn: () => string | void): void {
        try {
            const detail = fn();
            probe.pass(name, detail ?? 'ok');
        } catch (error) {
            probe.fail(name, error instanceof Error ? error.message : String(error));
        }
    },
    results(): readonly ProbeResult[] {
        return results;
    },
    reset(): void {
        results.length = 0;
    },
};
