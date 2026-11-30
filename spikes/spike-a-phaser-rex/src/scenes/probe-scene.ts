import Phaser from 'phaser';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../game-config';

export const ProbeSceneKey = 'ProbeScene';

export type ProbeResult = { name: string; ok: boolean; detail: string };

const FONT = '"Noto Sans SC", system-ui, sans-serif';
const C = {
    panel: 0x1b2230,
    card: 0x243044,
    line: 0x33415a,
    accent: 0x54c2f0,
    white: 0xffffff,
    text: '#e7eef8',
    dim: '#9fb0c7',
    onAccent: '#0b1017',
    good: '#63d68b',
};

type RexAdd = Record<string, (config: Record<string, unknown>) => unknown>;
type RexScene = { rexUI?: { add?: RexAdd } };
type Layoutable = { layout?: () => unknown };

/**
 * Spike A 的全部 probe。
 *
 * 实测结论（写进 docs/03-RexUI兼容性.md）：
 *   1. 没有 `add.button`，单按钮用原生 setInteractive 或 `add.buttons`
 *   2. 工厂方法挂在 prototype 上（114 个），`Object.keys` 只数到 1
 *   3. 工厂方法必须 `fn.call(add, config)`，否则丢 `this.scene`
 *   4. Sizer 系组件默认 `origin: 0.5`，x/y 是中心点
 *   5. **组件创建后必须显式 `.layout()`**，RexUI 不会再自动调
 *   6. inputText 需要 `dom.createContainer: true`
 */
export class ProbeScene extends Phaser.Scene {
    private results: ProbeResult[] = [];
    private readonly created: unknown[] = [];

    constructor() {
        super(ProbeSceneKey);
    }

    create(): void {
        this.cameras.main.setBackgroundColor(0x10141c);
        this.drawStage();

        this.probe('Phaser 版本是 4.x', () => {
            if (!Phaser.VERSION.startsWith('4')) throw new Error(`实际 ${Phaser.VERSION}`);
            return Phaser.VERSION;
        });
        this.probe('scene.rexUI 已注入', () => {
            const names = this.collectFactoryNames();
            if (names.length < 10) throw new Error(`只找到 ${names.length} 个工厂方法`);
            return `${names.length} 个工厂方法`;
        });
        this.probe('渲染器是 WebGL', () => {
            const type = this.sys.game.renderer?.type;
            if (type !== Phaser.WEBGL) throw new Error(`type=${String(type)}`);
            return 'WEBGL';
        });

        this.probe('RexUI sizer', () => this.buildSizer());
        this.probe('RexUI label', () => this.buildLabel());
        this.probe('RexUI buttons + 原生点击', () => this.buildButtons());
        this.probe('RexUI tabPages', () => this.buildTabs());
        this.probe('RexUI scrollablePanel', () => this.buildScrollPanel());
        this.probe('RexUI inputText', () => this.buildInputText());
        this.probe('RexUI dialog', () => this.buildDialog());
        this.probe('RexUI toast', () => this.buildToast());
        this.probe('中文 Text（基线）', () => this.checkChineseText());
        this.probe('布局真的执行了（宽高非 1x1）', () => this.checkLayoutApplied());

        this.publish();
    }

    private collectFactoryNames(): string[] {
        const add = this.rexAdd();
        const names = new Set<string>();
        let cur: object | null = add;
        while (cur && cur !== Object.prototype) {
            for (const key of Object.getOwnPropertyNames(cur)) {
                // 跳过 Object 自带的 hasOwnProperty / toString 之类
                if (typeof (add as unknown as Record<string, unknown>)[key] === 'function') names.add(key);
            }
            cur = Object.getPrototypeOf(cur) as object | null;
        }
        return [...names];
    }    private rexAdd(): RexAdd {
        const scene = this as unknown as RexScene;
        const add = scene.rexUI?.add;
        if (!add) throw new Error('scene.rexUI.add 不存在');
        return add;
    }

    /**
     * 调 RexUI 工厂并**立即布局**。
     * 不调 layout() 的话，组件会停在 1x1、子对象全在 (0,0)——
     * 截图看起来就是"全叠在左上角"，很容易被误判成坐标写错。
     *
     * 注意：`addPage` / `addButton` 之后还要再调一次 `relayout()`，
     * 否则新加的子对象不会被定位。
     */
    private makeRex(method: string, config: Record<string, unknown>): Layoutable {
        const add = this.rexAdd();
        const fn = add[method];
        if (typeof fn !== 'function') {
            const near = Object.keys(add).filter((k) => k.toLowerCase().includes(method.slice(0, 4).toLowerCase()));
            throw new Error(`add.${method} 不存在；相近：${near.join(', ') || '无'}`);
        }
        const obj = fn.call(add, config) as Layoutable;
        // inputText 这类非 Sizer 组件没有 layout()，不能一律要求
        if (typeof obj.layout === 'function') obj.layout();
        this.created.push(obj);
        return obj;
    }

    private relayout(obj: Layoutable): void {
        if (typeof obj.layout === 'function') obj.layout();
    }

    private drawStage(): void {
        const g = this.add.graphics();
        g.fillStyle(C.panel, 1);
        g.fillRoundedRect(24, 108, DESIGN_WIDTH - 48, DESIGN_HEIGHT - 232, 16);

        this.add.text(36, 36, 'Spike A · Phaser 4 + RexUI', {
            fontFamily: FONT,
            fontSize: '30px',
            color: C.text,
        });
        this.add.text(36, 78, 'sizer / label / buttons / tabs / scroll / input / dialog / toast', {
            fontFamily: FONT,
            fontSize: '15px',
            color: C.dim,
        });
    }

    private probe(name: string, fn: () => string | void): void {
        try {
            const detail = fn();
            this.results.push({ name, ok: true, detail: detail ?? 'ok' });
            this.log(`✅ ${name}${detail ? ` · ${detail}` : ''}`);
        } catch (error) {
            const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
            this.results.push({ name, ok: false, detail });
            this.log(`❌ ${name} · ${detail}`);
        }
    }

    private buildSizer(): string {
        const sizer = this.makeRex('sizer', {
            x: 60,
            y: 140,
            width: 600,
            height: 56,
            origin: 0,
            orientation: 'x',
            space: { left: 12, right: 12, item: 12 },
        }) as unknown as { width: number; height: number };
        if (sizer.width !== 600) throw new Error(`layout 后宽度应为 600，实际 ${sizer.width}`);
        return `${sizer.width}×${sizer.height}`;
    }

    private buildLabel(): string {
        const label = this.makeRex('label', {
            x: 60,
            y: 212,
            width: 600,
            height: 60,
            origin: 0,
            background: this.add.rectangle(0, 0, 600, 60, C.card).setOrigin(0),
            text: this.add.text(0, 0, '标签：一行说明文字（中文换行测试）', {
                fontFamily: FONT,
                fontSize: '18px',
                color: C.text,
            }),
            space: { left: 16, right: 16, top: 12, bottom: 12 },
        }) as unknown as { width: number; height: number };
        return `${Math.round(label.width)}×${Math.round(label.height)}`;
    }

    /**
     * 点击命中测试放在**原生 interactive Text** 上：
     * 塞进 RexUI 组件的对象会被布局搬走，不适合做定点测试。
     */
    private buildButtons(): string {
        const button = this.add
            .text(60, 288, '点我（原生交互）', {
                fontFamily: FONT,
                fontSize: '20px',
                color: C.onAccent,
                backgroundColor: '#54c2f0',
                padding: { left: 24, right: 24, top: 14, bottom: 14 },
            })
            .setOrigin(0)
            .setInteractive({ useHandCursor: true });
        button.on('pointerup', () => this.log('🖱️ 按钮 pointerup 已触发'));

        (window as unknown as { __SPIKE_A_HIT__?: unknown }).__SPIKE_A_HIT__ = {
            x: button.x,
            y: button.y,
            width: button.width,
            height: button.height,
        };

        const inner = this.add
            .text(0, 0, 'buttons 组件内按钮', {
                fontFamily: FONT,
                fontSize: '16px',
                color: C.text,
                backgroundColor: '#2b3a52',
                padding: { left: 12, right: 12, top: 8, bottom: 8 },
            })
            .setOrigin(0);
        const group = this.makeRex('buttons', {
            x: 260,
            y: 288,
            width: 400,
            height: 48,
            origin: 0,
            buttons: [inner],
            space: { left: 12, item: 12 },
        }) as unknown as { width: number; height: number };

        return `原生点击 + buttons ${Math.round(group.width)}×${Math.round(group.height)}`;
    }

    /**
     * TabPages 的 tabs 不是 `[{label}]`，而是**真正的 GameObject 按钮**，
     * 页面要用 addPage(key, tabGO, pageGO) 逐个加。
     * 传纯对象只会得到一个空白条（这是最容易踩的坑）。
     */
    private buildTabs(): string {
        const tabPages = this.makeRex('tabPages', {
            x: 60,
            y: 360,
            width: 600,
            height: 170,
            origin: 0,
            background: this.add.rectangle(0, 0, 600, 170, C.card).setOrigin(0),
            space: { item: 8, left: 8, right: 8, top: 8, bottom: 8 },
        }) as unknown as {
            width: number;
            height: number;
            addPage: (key: string, tab: Phaser.GameObjects.GameObject, page: Phaser.GameObjects.GameObject) => unknown;
            swapPage?: (key: string | number, fadeInDuration?: number) => unknown;
        };

        const labels = ['经营', '升级', '设置'];
        labels.forEach((label, index) => {
            const tab = this.add
                .text(0, 0, label, {
                    fontFamily: FONT,
                    fontSize: '18px',
                    color: index === 0 ? C.onAccent : C.text,
                    backgroundColor: index === 0 ? '#54c2f0' : '#2b3a52',
                    padding: { left: 18, right: 18, top: 10, bottom: 10 },
                })
                .setOrigin(0);

            const page = this.add.text(0, 0, `${label}页内容`, {
                fontFamily: FONT,
                fontSize: '20px',
                color: C.text,
            });

            tabPages.addPage(`tab-${index}`, tab, page);
        });

        // addPage 之后必须重新布局，否则 tab 按钮与页面停在 (0,0) 且尺寸为 0
        this.relayout(tabPages as unknown as Layoutable);
        tabPages.swapPage?.(0);

        return `${Math.round(tabPages.width)}×${Math.round(tabPages.height)}（3 页，已重新布局）`;
    }

    /**
     * ScrollablePanel 的内容必须是 **能自报高度的 Sizer**。
     * 传裸 Container 的话 ScrollableBlock 读不到 child.rexSizer，
     * 高度算成 0，mask 也就是 0 高——内容全部被裁掉（表现为"面板空白"）。
     */
    private buildScrollPanel(): string {
        const content = this.makeRex('sizer', {
            x: 0,
            y: 0,
            width: 568,
            orientation: 'y',
            space: { item: 8, left: 8, right: 8, top: 8, bottom: 8 },
            // Sizer 的默认对齐是居中；列表要左对齐
            align: 'left',
        }) as unknown as {
            add: (child: Phaser.GameObjects.GameObject, config?: Record<string, unknown>) => unknown;
        };

        for (let i = 0; i < 14; i += 1) {
            const row = this.add.text(0, 0, `列表项 ${i + 1}：中文内容`, {
                fontFamily: FONT,
                fontSize: '18px',
                color: C.text,
            });
            content.add(row, { align: 'left', expand: false });
        }
        this.relayout(content as unknown as Layoutable);

        const panel = this.makeRex('scrollablePanel', {
            x: 60,
            y: 548,
            width: 600,
            height: 190,
            origin: 0,
            background: this.add.rectangle(0, 0, 600, 190, C.card).setOrigin(0),
            panel: {
                child: content,
                mask: { padding: 1 },
            },
        }) as unknown as { width: number; height: number };
        return `${Math.round(panel.width)}×${Math.round(panel.height)}（14 项，内容 Sizer 自报高度）`;
    }

    /**
     * inputText 是**真实 DOM `<input>`**（Phaser DOMElement），不是 canvas 对象：
     *   - 需要 `dom.createContainer: true`，否则直接抛 "No DOM Container..."
     *   - 样式走 CSS（fontSize / color / backgroundColor / paddingLeft…）
     *   - **origin 不生效**：它按中心点定位（实测 x 偏了 -w/2），
     *     所以坐标要给中心点，或者用 setOrigin(0) 后再设位置
     */
    private buildInputText(): string {
        const width = 420;
        const height = 52;
        const left = 60;
        const top = 756;

        const input = this.makeRex('inputText', {
            // DOMElement 忽略 origin 配置，按中心定位 → 这里换算成中心点
            x: left + width / 2,
            y: top + height / 2,
            width,
            height,
            type: 'text',
            fontSize: '18px',
            color: '#0b1017',
            backgroundColor: '#ffffff',
            paddingLeft: '12px',
            paddingRight: '12px',
            border: '0',
            outline: 'none',
            placeholder: '请输入店名（中文）',
            value: '',
        }) as unknown as { width: number; height: number };
        return `${Math.round(input.width)}×${Math.round(input.height)}（DOM input，中心定位）`;
    }

    private buildDialog(): string {
        const dialog = this.makeRex('dialog', {
            x: 60,
            y: 828,
            width: 600,
            height: 180,
            origin: 0,
            background: this.add.rectangle(0, 0, 600, 180, C.card).setOrigin(0).setStrokeStyle(1, C.line),
            title: this.add.text(0, 0, '弹窗标题', { fontFamily: FONT, fontSize: '22px', color: C.text }),
            content: this.add.text(0, 0, '弹窗正文（中文排版检查）', {
                fontFamily: FONT,
                fontSize: '18px',
                color: C.text,
            }),
            actions: [
                this.add.text(0, 0, '知道了', {
                    fontFamily: FONT,
                    fontSize: '18px',
                    color: '#54c2f0',
                    padding: { left: 16, right: 16, top: 8, bottom: 8 },
                }),
            ],
        }) as unknown as { width: number; height: number };
        return `${Math.round(dialog.width)}×${Math.round(dialog.height)}`;
    }

    private buildToast(): string {
        const toast = this.makeRex('toast', {
            x: 60,
            y: 1028,
            width: 600,
            height: 52,
            origin: 0,
            background: this.add.rectangle(0, 0, 600, 52, 0x1b2230).setOrigin(0).setStrokeStyle(1, C.line),
            text: this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '18px', color: C.good }),
            duration: { in: 200, hold: 1800, out: 300 },
            transitIn: 'popUp',
            transitOut: 'scaleDown',
        }) as unknown as { width: number; height: number; showMessage?: (m: string) => void };

        if (typeof toast.showMessage !== 'function') throw new Error('toast 缺少 showMessage()');
        toast.showMessage('Toast：已保存');
        return `${Math.round(toast.width)}×${Math.round(toast.height)}`;
    }

    private checkChineseText(): string {
        const text = this.add.text(60, 1100, '中文排版：永　测（含全角空格）', {
            fontFamily: FONT,
            fontSize: '18px',
            color: C.good,
        });
        const width = text.width;
        if (width < 40) throw new Error(`文本宽度异常：${width}`);
        return `宽度 ${Math.round(width)}px`;
    }

    /** 关键断言：如果 layout() 没生效，Sizer 系组件宽度都会是 1。 */
    private checkLayoutApplied(): string {
        // 只查本次自己创建、且支持 layout() 的组件。
        // 不能扫 children.list：tabPages / dialog 内部还有自己的子 Sizer（空组是 0x0，正常）。
        const bad = this.created
            .filter((o) => typeof (o as unknown as Layoutable).layout === 'function')
            .filter((o) => {
                const w = (o as unknown as { width: number }).width;
                const h = (o as unknown as { height: number }).height;
                return w <= 1 || h <= 1;
            });
        if (this.created.length === 0) throw new Error('没有创建任何 RexUI 组件');
        if (bad.length > 0) {
            const names = bad.map((o) => String((o as unknown as { type: string }).type));
            throw new Error(`${bad.length}/${this.created.length} 个组件仍是 1x1：${names.join(', ')}`);
        }
        return `${this.created.length} 个组件全部完成布局`;
    }

    private publish(): void {
        const failed = this.results.filter((r) => !r.ok);
        this.log(`—— ${this.results.length - failed.length} 通过 / ${failed.length} 失败`);

        (window as unknown as { __SPIKE_A__?: unknown }).__SPIKE_A__ = {
            version: Phaser.VERSION,
            probes: this.results,
        };

        const box = document.getElementById('fail');
        if (box && failed.length > 0) {
            box.style.display = 'block';
            box.textContent = failed.map((r) => `❌ ${r.name}\n${r.detail}`).join('\n\n');
        }
    }

    private log(line: string): void {
        const box = document.getElementById('log');
        if (box) box.textContent = `${box.textContent ?? ''}${line}\n`;
        console.log(`[spike-a] ${line}`);
    }
}
