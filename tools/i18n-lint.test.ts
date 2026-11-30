import { describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const LINT = path.join(ROOT, 'tools', 'i18n-lint.mjs');

async function makeProject(label, uiSource) {
    const base = await mkdtemp(path.join(os.tmpdir(), `hgf-i18n-lint-${label}-`));
    await mkdir(path.join(base, 'src', 'ui'), { recursive: true });
    await writeFile(path.join(base, 'src', 'ui', 'Ui.ts'), uiSource, 'utf8');
    return base;
}

describe('i18n call lint', () => {
    it('accepts literal translation calls', async () => {
        const project = await makeProject(
            'good',
            "export const label = tr('金币');\nexport const info = trFormat('库存 %s 份', 3);\n",
        );
        const { stdout } = await execFileAsync(process.execPath, [LINT, project]);
        expect(stdout).toContain('i18n 调用合规');
    }, 30000);

    it('rejects non-literal translation calls', async () => {
        const project = await makeProject(
            'bad',
            "const msg = '金币';\nexport const label = tr(msg);\n",
        );
        let error: any;
        try {
            await execFileAsync(process.execPath, [LINT, project]);
        } catch (caught) {
            error = caught;
        }
        expect(error).toBeTruthy();
        const output = `${error?.stdout ?? ''}${error?.stderr ?? ''}`;
        expect(output).toContain('第一参数必须是字符串字面量');
    }, 30000);
});
