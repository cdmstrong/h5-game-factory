/**
 * Babylon 宿主 spike（D2）的探针注册表。
 *
 * 与 spike-b 的 registry 同一套形状，只是全局名换成 `__SPIKE_D2__`。
 * 同名探针只保留最后一次，便于 HMR / 重复挂载时看最终状态。
 */

export type ProbeResult = { name: string; ok: boolean; detail: string };

type Registry = {
    probes: ProbeResult[];
    add: (name: string, ok: boolean, detail: string) => void;
    flush: () => void;
};

const state: Registry = {
    probes: [],
    add(name, ok, detail) {
        const index = this.probes.findIndex((p) => p.name === name);
        const entry = { name, ok, detail };
        if (index >= 0) this.probes[index] = entry;
        else this.probes.push(entry);
        console.log(`[spike-d2] ${ok ? '✅' : '❌'} ${name} · ${detail}`);
        this.flush();
    },
    flush() {
        (window as unknown as { __SPIKE_D2__?: unknown }).__SPIKE_D2__ = {
            probes: this.probes,
            extra: extra(),
        };
    },
};

/** 额外状态：verify.cjs 需要的拾取坐标、投影坐标等 */
let extraState: Record<string, unknown> = {};
function extra(): Record<string, unknown> {
    return extraState;
}

export const probe = {
    pass(name: string, detail: string): void {
        state.add(name, true, detail);
    },
    fail(name: string, detail: string): void {
        state.add(name, false, detail);
    },
    run(name: string, fn: () => string | void): void {
        try {
            const detail = fn();
            state.add(name, true, detail ?? 'ok');
        } catch (error) {
            state.add(name, false, error instanceof Error ? `${error.name}: ${error.message}` : String(error));
        }
    },
    setExtra(key: string, value: unknown): void {
        extraState = { ...extraState, [key]: value };
        state.flush();
    },
    reset(): void {
        state.probes = [];
        extraState = {};
        state.flush();
    },
};

export function probeResults(): ProbeResult[] {
    return state.probes;
}
