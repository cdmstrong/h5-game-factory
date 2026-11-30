import Phaser from 'phaser';
import type { ThreeLayer } from './three-layer';
import type { SpikeCState } from './state';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from './state';

/**
 * Phaser 层：透明画布（z-index 1）在上，收全部输入。
 *
 * 输入路由（形态 2 的核心约定）：
 *   1. HUD 交互对象（按钮）先收
 *   2. 标记为"穿透"的区域把指针坐标换算成 Three NDC 再转发
 *   3. 其余区域吞掉（弹窗遮罩之类）
 *
 * 坐标链（这是最容易错的地方）：
 *   pointer 世界坐标（= Phaser 设计坐标，720×1280）
 *     → 减去 letterbox：Phaser FIT 模式下 canvas 可能只占屏幕一部分，
 *       但 pointer.x/y 已经是**设计坐标系**的值，所以不需要再换算
 *     → NDC.x = x / DESIGN_WIDTH * 2 - 1
 *     → NDC.y = -(y / DESIGN_HEIGHT * 2 - 1)
 *
 * 实测要点：拿 Phaser 的 pointer.x/y（设计坐标）直接映射，
 * **不要**拿 event.clientX（屏幕坐标）——那要自己扣 letterbox。
 */
export class RouterScene extends Phaser.Scene {
    private three: ThreeLayer | null = null;
    private state!: SpikeCState;

    private pickZone!: Phaser.GameObjects.Rectangle;
    private hudButton!: Phaser.GameObjects.Container;
    private statusText!: Phaser.GameObjects.Text;

    constructor() {
        super('RouterScene');
    }

    init(): void {
        this.state = (this.registry.get('spikeState') ?? {
            threePicks: 0,
            phaserClicks: 0,
            lastNdc: null,
            lastHit: null,
            contextLost: 0,
            threePrograms: 0,
        }) as SpikeCState;
        this.registry.set('spikeState', this.state);
    }

    preload(): void {
        this.three = this.registry.get('threeLayer') as ThreeLayer | null;
    }

    create(): void {
        const FONT = '"Noto Sans SC", system-ui, sans-serif';

        this.cameras.main.setBackgroundColor('rgba(0,0,0,0)');

        // —— 3D 拾取转发区（透明，铺在 3D 方块所在范围）
        this.pickZone = this.add
            .rectangle(DESIGN_WIDTH / 2, DESIGN_HEIGHT * 0.38, DESIGN_WIDTH - 96, 560, 0x000000, 0)
            .setOrigin(0.5)
            .setInteractive({ useHandCursor: true });
        this.pickZone.on('pointerup', (pointer: Phaser.Input.Pointer) => this.forwardToThree(pointer));

        // —— HUD：标题与状态（不拦截 3D 区，只放上方）
        this.add
            .text(24, 24, '形态 2 · 双 canvas 输入路由', {
                fontFamily: FONT,
                fontSize: '26px',
                color: '#e7eef8',
            })
            .setDepth(10);

        this.statusText = this.add
            .text(24, 64, '3D 拾取 0 · HUD 点击 0', {
                fontFamily: FONT,
                fontSize: '18px',
                color: '#8fa3bb',
            })
            .setDepth(10);

        // —— HUD 按钮（验证 Phaser 自己的交互还活着）
        const label = this.add
            .text(0, 0, 'HUD 按钮', {
                fontFamily: FONT,
                fontSize: '20px',
                color: '#06121b',
            })
            .setOrigin(0.5);
        const bg = this.add.graphics();
        bg.fillStyle(0x54c2f0, 1);
        bg.fillRoundedRect(-90, -28, 180, 56, 12);
        bg.setPosition(-90, -28);

        this.hudButton = this.add.container(DESIGN_WIDTH - 130, 210, [bg, label]);
        this.hudButton.setSize(180, 56);
        this.hudButton.setDepth(10);

        // 输入交给独立 Rectangle（Container 的 hitArea 不可靠，见 docs/06 第 1 条）
        const hitZone = this.add
            .rectangle(DESIGN_WIDTH - 130 - 90, 210 - 28, 180, 56, 0x000000, 0)
            .setOrigin(0, 0)
            .setInteractive({ useHandCursor: true });
        hitZone.on('pointerup', () => {
            this.state.phaserClicks += 1;
            label.setText(`HUD 点击 ${this.state.phaserClicks}`);
        });
        (this.hudButton as unknown as { hitZone?: Phaser.GameObjects.Rectangle }).hitZone = hitZone;

        this.refreshStatus();

        (window as unknown as { __SPIKE_C__?: unknown }).__SPIKE_C__ = this.state;
    }

    /** 把 Phaser 指针坐标换算成 NDC 并让 Three 拾取 */
    private forwardToThree(pointer: Phaser.Input.Pointer): void {
        if (!this.three) return;

        // Phaser 的 pointer.x/y 在 FIT 缩放后仍是**设计坐标**（0..720 / 0..1280）
        const ndcX = (pointer.x / DESIGN_WIDTH) * 2 - 1;
        const ndcY = -(pointer.y / DESIGN_HEIGHT) * 2 + 1;

        this.state.lastNdc = { x: Number(ndcX.toFixed(4)), y: Number(ndcY.toFixed(4)) };
        const hit = this.three.pickAt(ndcX, ndcY);
        if (hit) {
            this.state.threePicks += 1;
            this.state.lastHit = hit;
        }
        this.refreshStatus();
    }

    private refreshStatus(): void {
        const hit = this.state.lastHit ? ` · 命中 ${this.state.lastHit}` : '';
        this.statusText.setText(`3D 拾取 ${this.state.threePicks} · HUD 点击 ${this.state.phaserClicks}${hit}`);
    }

    override update(_time: number, delta: number): void {
        // Phaser 是唯一时钟：Three 拿 Phaser 的 delta 渲染
        this.three?.update(delta / 1000, this.time.now / 1000);
        this.state.threePrograms = this.three?.programCount() ?? 0;
        (window as unknown as { __SPIKE_C__?: unknown }).__SPIKE_C__ = this.state;
    }
}
