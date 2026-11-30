export type ProbeResult = { name: string; ok: boolean; detail: string };

type Registry = {
    probes: ProbeResult[];
    add: (name: string, ok: boolean, detail: string) => void;
    flush: () => void;
};

const state: Registry = {
    probes: [],
    add(name, ok, detail) {
        // 同名 probe 只保留最后一次（StrictMode 会重跑一遍）
        const index = this.probes.findIndex((p) => p.name === name);
        const entry = { name, ok, detail };
        if (index >= 0) this.probes[index] = entry;
        else this.probes.push(entry);
        console.log(`[spike-b] ${ok ? '✅' : '❌'} ${name} · ${detail}`);
        this.flush();
    },
    flush() {
        (window as unknown as { __SPIKE_B__?: unknown }).__SPIKE_B__ = {
            probes: this.probes,
        };
    },
};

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
    reset(): void {
        state.probes = [];
        state.flush();
    },
};

export function probeResults(): ProbeResult[] {
    return state.probes;
}
