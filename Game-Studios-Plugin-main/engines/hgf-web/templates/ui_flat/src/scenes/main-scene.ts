import Phaser from 'phaser';
import { GameRuntime } from '../framework/hgf/app/game-runtime';
import { GameShell } from './game-shell';
import { TycoonState, type GameSnapshot } from '../game/domain/tycoon-state';
import { BusinessPage } from '../game/pages/business-page';
import { UpgradePage } from '../game/pages/upgrade-page';
import { SettingsPage } from '../game/pages/settings-page';
import { TOKENS } from '../theme/tokens';
import { probe } from '../probe/registry';
import { createSaveService, restoreGame, saveNow, startAutoSave } from '../game/save-wiring';

export const MainSceneKey = 'MainScene';

/**
 * 主场景：只负责"装配"。
 *
 * 顺序固定：
 *   1. 建 runtime（先给一个空状态占位）
 *   2. 异步读档 → 换掉状态 → 离线结算
 *   3. 建 shell、挂页面
 *   4. 接主循环 → tick，并启动定时存盘
 *
 * 读档是异步的，但 Phaser 的 create() 是同步的：所以先用新档开局，
 * 读到档后再把 runtime 的状态换掉并刷新一次。玩家的观感是"秒进"。
 */
export class MainScene extends Phaser.Scene {
    private runtime!: GameRuntime<TycoonState, GameSnapshot>;
    private shell!: GameShell;
    private save = createSaveService();
    private stopAutoSave: (() => void) | null = null;
    private toast?: Phaser.GameObjects.Text;
    private readonly onLocaleChanged = (): void => this.shell?.rebuildCurrent();

    constructor() {
        super(MainSceneKey);
    }

    create(): void {
        this.runtime = new GameRuntime<TycoonState, GameSnapshot>({
            state: new TycoonState(),
            toSnapshot: (s) => s.toSnapshot(),
        });

        this.shell = new GameShell(this, this.runtime);
        const origin = this.contentOrigin();
        this.shell.addPage(new BusinessPage(this, this.runtime, origin));
        this.shell.addPage(new UpgradePage(this, this.runtime, origin));
        this.shell.addPage(new SettingsPage(this, this.runtime, origin));
        this.shell.mount();
        window.addEventListener('hgf:locale-changed', this.onLocaleChanged);

        this.runtime.events.on('message', ({ text }) => this.showToast(text));

        probe.pass('主场景装配完成', `页面 ${this.shell.pageCount} 个：经营 / 升级 / 设置`);

        void this.restoreAndStart();
        window.dispatchEvent(new CustomEvent('ui-flat:ready'));
    }

    private async restoreAndStart(): Promise<void> {
        try {
            const restored = await restoreGame(this.save);
            if (!restored.fresh) {
                this.runtime.replaceState(restored.state);
                this.runtime.settleOffline(restored.savedAt);
                this.shell.refresh();
                probe.pass('读档成功', `金币 ${restored.state.coins} · 等级 ${restored.state.level}`);
            } else {
                probe.pass('新档开局', `金币 ${this.runtime.getSnapshot().coins}`);
            }
        } catch (error) {
            // 迁移失败：明确告知，不静默新开档
            probe.fail('读档失败', error instanceof Error ? error.message : String(error));
            this.showToast('存档读取失败，已按新档开始');
        }

        this.runtime.markSeen();
        this.stopAutoSave = startAutoSave(this.save, () => this.runtime.getState());

        // 切后台/关闭前补写一次，避免丢最后一小段进度
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) void saveNow(this.save, this.runtime.getState());
        });

        this.updateDebugState();
    }

    override update(_time: number, delta: number): void {
        this.runtime.tickFrame(delta);
        this.updateDebugState();
    }

    private updateDebugState(): void {
        const snapshot = this.runtime.getSnapshot();
        (window as unknown as { __SPIKE_UI_FLAT__?: unknown }).__SPIKE_UI_FLAT__ = {
            pageCount: this.shell.pageCount,
            activeTitle: this.shell.activeTitle,
            coins: snapshot.coins,
            level: snapshot.level,
            day: snapshot.day,
        };
    }

    private contentOrigin(): { x: number; y: number; width: number } {
        return {
            x: TOKENS.page.margin,
            y: TOKENS.layout.headerH + 16,
            width: TOKENS.design.width - TOKENS.page.margin * 2,
        };
    }

    private showToast(text: string): void {
        if (!text) return;

        this.toast?.destroy();

        const y = TOKENS.design.height - TOKENS.layout.navH - 80;
        const bg = this.add
            .rectangle(TOKENS.design.width / 2, y, 560, 56, TOKENS.color.surfaceAlt)
            .setStrokeStyle(1, TOKENS.color.border);
        const label = this.add
            .text(TOKENS.design.width / 2, y, text, {
                fontFamily: TOKENS.font_family,
                fontSize: `${TOKENS.font.body}px`,
                color: TOKENS.css.text,
            })
            .setOrigin(0.5);

        this.toast = label;
        this.time.delayedCall(1800, () => {
            label.destroy();
            bg.destroy();
            this.toast = undefined;
        });
    }

    shutdown(): void {
        window.removeEventListener('hgf:locale-changed', this.onLocaleChanged);
        this.stopAutoSave?.();
        this.stopAutoSave = null;
        void saveNow(this.save, this.runtime.getState());
    }
}
