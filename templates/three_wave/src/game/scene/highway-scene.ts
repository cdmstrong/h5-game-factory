/**
 * 3D 公路场景：波次 + 9 种小怪 + BOSS。
 *
 * 分层约定：
 *   - 本文件只做 Three 绘制 + 每帧物理推进 + 命中检测
 *   - 规则结算走 runtime.dispatch('kill' | 'leak' | 'toxic')，UI 走 React DOM
 *   - 每帧读 runtime.getSnapshot()，不用 React state 驱动 3D
 *   - 不自建 rAF / setAnimationLoop；唯一循环在 ThreeHost
 *
 * 性能：僵尸所有部件（含标识部件）都是 InstancedMesh，drawcall 与数量无关。
 */

import * as THREE from 'three';
import type { ThreeRuntime } from '../../framework/hgf/render-three/three-runtime';
import type { GameRuntime } from '../../framework/hgf/app/game-runtime';
import { BALANCE, BOSS_TYPE, ELITE_AFFIXES, ENEMY_TYPES, WEAPON_BASE, enemiesForWave, type EnemyType, type EliteAffix } from '../data/game-data';
import type { GameSnapshot, HighwayState } from '../domain/highway-state';

export type HighwaySceneStats = {
    calls: number;
    tris: number;
    zombies: number;
    bullets: number;
    enemies: Record<string, number>;
    elites: number;
    /** 场上飞行中的 BOSS 酸弹数量 */
    spits: number;
    /** 当前是否处于全场冰冻 */
    frozen: boolean;
    /** BOSS 状态（无 BOSS 为 null）：位置/血量/狂暴/硬直/下次吐酸倒计时 */
    boss: { z: number; hp: number; enraged: boolean; stagger: number; spitT: number } | null;
    aim: { x: number; z: number };
};

export type HighwayScene = {
    update(delta: number): void;
    setAimFromScreen(clientX: number, clientY: number): void;
    setFiring(value: boolean): void;
    project(x: number, y: number, z: number): { x: number; y: number };
    stats(): HighwaySceneStats;
    /** 验收钩子：9 种小怪各生成一只 */
    spawnAllTypes(): void;
    /** 验收钩子：生成冲锋尸并立刻触发冲刺 */
    forceDash(): boolean;
    /** 验收钩子：触发一次毒区机制 */
    triggerToxic(): void;
    /** 验收钩子：BOSS 立刻吐一发酸弹（不等倒计时） */
    forceSpit(): boolean;
    /** 核弹：清屏全部僵尸 */
    nuke(): void;
    dispose(): void;
};

export type SfxKind = 'shoot' | 'hit' | 'crit' | 'kill' | 'hurt' | 'level' | 'boss' | 'shield' | 'wave';

export type HighwaySceneOptions = {
    runtime: GameRuntime<HighwayState, GameSnapshot>;
    onSfx?: (kind: SfxKind) => void;
    onFloatText?: (screen: { x: number; y: number }, text: string, color: string, size: number) => void;
    onFlash?: (alpha: number) => void;
    onCrosshair?: (x: number, y: number, firing: boolean) => void;
};

/* ---------------- 颜色与部件配方 ---------------- */

const C = {
    bg: '#1a0f0b', road: '#5d362c', line: '#f0ac1e', red: '#e0332a',
    white: '#f4efe6', olive: '#46502c', track: '#20231a', pad: '#8a8a80',
};

type PartDef = {
    size: [number, number, number];
    color: string;
    pivot: [number, number, number];
    basic?: boolean;
    /** 只有这些 trait 才显示；留空表示所有怪都有 */
    only?: readonly string[];
    /** 颜色取自怪物配置的哪个字段 */
    colorFrom?: 'skin' | 'body' | 'accent';
};

/** 僵尸朝 +z 走向炮台，相机也在 +z 侧 → 五官必须建在 +z 面 */
const Z_PART: Record<string, PartDef> = {
    body:    { size: [1.1, 1.4, 0.6],    color: '#4a6b3a', pivot: [0, 1.5, 0], colorFrom: 'body' },
    stain:   { size: [0.44, 0.3, 0.05],  color: '#7a2b22', pivot: [0.2, 1.48, 0.33], basic: true, colorFrom: 'accent' },
    head:    { size: [0.75, 0.75, 0.75], color: '#8fb56a', pivot: [0, 2.55, 0], colorFrom: 'skin' },
    hair:    { size: [0.82, 0.17, 0.82], color: '#24261c', pivot: [0, 2.95, 0] },
    socketL: { size: [0.23, 0.19, 0.06], color: '#171714', pivot: [-0.18, 2.69, 0.39], basic: true },
    socketR: { size: [0.23, 0.19, 0.06], color: '#171714', pivot: [0.18, 2.69, 0.39], basic: true },
    eyeL:    { size: [0.12, 0.11, 0.06], color: '#ff3b1f', pivot: [-0.18, 2.69, 0.44], basic: true, colorFrom: 'accent' },
    eyeR:    { size: [0.12, 0.11, 0.06], color: '#ff3b1f', pivot: [0.18, 2.69, 0.44], basic: true, colorFrom: 'accent' },
    mouth:   { size: [0.36, 0.17, 0.06], color: '#201a18', pivot: [0, 2.31, 0.39], basic: true },
    teeth:   { size: [0.28, 0.06, 0.06], color: '#f2ecdc', pivot: [0, 2.38, 0.43], basic: true },
    armL:    { size: [0.28, 0.28, 1.1],  color: '#7fa25c', pivot: [-0.72, 1.95, 0.55], colorFrom: 'skin' },
    armR:    { size: [0.28, 0.28, 1.1],  color: '#7fa25c', pivot: [0.72, 1.95, 0.55], colorFrom: 'skin' },
    handL:   { size: [0.34, 0.3, 0.34],  color: '#8fb56a', pivot: [-0.72, 1.95, 1.12], colorFrom: 'skin' },
    handR:   { size: [0.34, 0.3, 0.34],  color: '#8fb56a', pivot: [0.72, 1.95, 1.12], colorFrom: 'skin' },
    legL:    { size: [0.35, 0.8, 0.35],  color: '#3a3a30', pivot: [-0.3, 0.4, 0] },
    legR:    { size: [0.35, 0.8, 0.35],  color: '#3a3a30', pivot: [0.3, 0.4, 0] },
    /* ↑ 基础 16 部件；↓ 标识部件（不用的 trait 写零缩放隐藏，drawcall 不变） */
    armor:   { size: [1.28, 0.9, 0.12],  color: '#c7ced2', pivot: [0, 1.6, 0.36], basic: true, only: ['armored'], colorFrom: 'accent' },
    bossPlate:{ size: [1.6, 1.1, 0.14],  color: '#6b2a24', pivot: [0, 1.6, 0.36], basic: true, only: ['boss'] },
    toxPust: { size: [0.5, 0.5, 0.28],   color: '#e4ff5a', pivot: [0, 1.75, -0.4], basic: true, only: ['toxic'], colorFrom: 'accent' },
    tumor:   { size: [0.65, 0.65, 0.4],  color: '#e8b9ff', pivot: [0, 2.0, -0.45], basic: true, only: ['splitter'], colorFrom: 'accent' },
    shield:  { size: [1.6, 1.6, 0.16],   color: '#d6ecff', pivot: [0, 1.7, 0.85], basic: true, only: ['shielded'], colorFrom: 'accent' },
    crown:   { size: [1.2, 0.28, 1.2],   color: '#ffd05a', pivot: [0, 3.08, 0], basic: true, only: ['boss'], colorFrom: 'accent' },
    /* —— 新三怪的标识件 —— */
    mortar:  { size: [0.5, 0.42, 0.7],   color: '#5a4a28', pivot: [0, 1.15, -0.55], basic: true, only: ['bomber'] },
    shell:   { size: [0.26, 0.26, 0.26], color: '#ffd05a', pivot: [0, 1.42, -0.55], basic: true, only: ['bomber'], colorFrom: 'accent' },
    spikes:  { size: [1.25, 0.18, 0.18], color: '#ffb0a0', pivot: [0, 2.05, 0.28], basic: true, only: ['charger'], colorFrom: 'accent' },
    packL:   { size: [0.5, 0.5, 0.5],    color: '#e0c0ff', pivot: [-0.72, 2.2, -0.35], basic: true, only: ['hauler'], colorFrom: 'accent' },
    packR:   { size: [0.5, 0.5, 0.5],    color: '#e0c0ff', pivot: [0.72, 2.2, -0.35], basic: true, only: ['hauler'], colorFrom: 'accent' },
};
const Z_ORDER = Object.keys(Z_PART);
const FACE_PARTS = new Set(['head', 'hair', 'socketL', 'socketR', 'eyeL', 'eyeR', 'mouth', 'teeth', 'crown']);
const WHITE = new THREE.Color('#fff4d0');
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

type Zombie = {
    slot: number;
    type: EnemyType;
    x: number;
    z: number;
    hp: number;
    maxHp: number;
    speed: number;
    shield: number;
    summonT: number;
    face: number;
    phase: number;
    seed: number;
    flash: number;
    /** 受击抖动剩余秒（**只影响外观，不再把速度归零**——旧实现会让怪被永久定身） */
    stagger: number;
    /** 击退内置冷却剩余秒：高射速下不让每发都推，避免怪被锁在远处 */
    kbCd: number;
    dying: number;
    dead: boolean;
    /** 裂变出的迷你怪不再分裂 */
    mini: boolean;
    /** 精英词条（0~2 个），null = 普通怪 */
    affix: EliteAffix | null;
    /** 毒尸机制用的临时标识：剧毒精英死亡也留毒区 */
    venomous: boolean;
    /** 嗜血词条：回血倒计时 */
    regenT: number;
    /** BOSS 吐酸倒计时（仅 BOSS；投弹尸复用为投掷倒计时） */
    spitT: number;
    /** BOSS 狂暴标记（血量低时提速，视觉发红） */
    enraged: boolean;
    /* —— 新三怪状态 —— */
    /** 冲锋尸：剩余冲刺秒（>0 = 冲刺中，霸体） */
    dashT: number;
    /** 冲锋尸：本波是否已冲过（一次冲刺，避免无限霸体） */
    dashed: boolean;
    /** 驮尸：剩余驮载盾卫数 */
    passengers: number;
};

type Bullet = {
    mesh: THREE.Mesh;
    v: THREE.Vector3;
    dmg: number;
    crit: boolean;
    left: number;
    hit: Set<Zombie>;
    frag: boolean;
    life?: number;
    spin?: number;
    g?: number;
    /** 磁力弹道：每秒转向速度（rad/s），0 = 直线 */
    magnet?: number;
    /** 弹片风暴：命中时爆出的致命弹片数 */
    shrapnel?: number;
    /** 致命弹片标记（弹片本身也是子弹） */
    isShrapnel?: boolean;
    /** 本帧从上一位置到当前位置的轨迹，供连续碰撞检测使用 */
    prev: THREE.Vector3;
};

const noSpec = { flatShading: true, shininess: 0, specular: 0x000000 } as const;

export function createHighwayScene(three: ThreeRuntime, options: HighwaySceneOptions): HighwayScene {
    const { scene, camera, renderer } = three;
    const { runtime, onSfx, onFloatText, onFlash, onCrosshair } = options;

    setCamera(camera, 0, 0);
    renderer.setClearColor(new THREE.Color(C.bg), 1);
    scene.add(new THREE.HemisphereLight(0xffd9b0, 0x4a1c14, 1.15));
    scene.add(new THREE.AmbientLight(0xffffff, 0.22));
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.6);
    sun.position.set(-10, 24, 12);
    sun.castShadow = false;
    scene.add(sun);
    renderer.shadowMap.enabled = false;

    const flat = (w: number, h: number, d: number, color: string, x: number, y: number, z: number): THREE.Mesh => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshPhongMaterial({ color, ...noSpec }));
        mesh.position.set(x, y, z);
        scene.add(mesh);
        return mesh;
    };
    const solid = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D): void => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshPhongMaterial({ color, ...noSpec }));
        mesh.position.set(x, y, z);
        parent.add(mesh);
    };

    /* ---- 公路（长焦下延伸到画面外，重复元素 InstancedMesh）----
       材质保留引用：关卡切换时按 levelPalette 换色 */
    const roadMat = new THREE.MeshPhongMaterial({ color: C.road, ...noSpec });
    flat(10, 0.2, 340, '#000000', 0, -0.1, -90).material = roadMat;
    const SEG = 5, N_SEG = 64, Z0 = -160;
    const m4 = new THREE.Matrix4();
    const dashMat = new THREE.MeshPhongMaterial({ color: C.line, ...noSpec });
    const dashMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 0.06, 2.2), dashMat, N_SEG);
    for (let k = 0; k < N_SEG; k += 1) { m4.makeTranslation(0, 0.03, Z0 + k * SEG); dashMesh.setMatrixAt(k, m4); }
    dashMesh.frustumCulled = false; scene.add(dashMesh);
    const edgeMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.55, 3),
        new THREE.MeshPhongMaterial({ color: 0xffffff, ...noSpec }), N_SEG * 2);
    const red = new THREE.Color(C.red), white = new THREE.Color(C.white);
    const crateMats: THREE.MeshPhongMaterial[] = [];
    let ei = 0;
    for (let k = 0; k < N_SEG; k += 1) {
        for (const [x, color] of [[-5.5, k % 2 === 0 ? red : white], [5.5, k % 2 === 0 ? white : red]] as const) {
            m4.makeTranslation(x, 0.28, Z0 + k * SEG);
            edgeMesh.setMatrixAt(ei, m4); edgeMesh.setColorAt(ei, color); ei += 1;
        }
    }
    edgeMesh.frustumCulled = false; scene.add(edgeMesh);
    for (const [x, z, color] of [[-4, -30, C.line], [4, -10, C.red], [-4, 15, C.line], [4, 40, C.line]] as const) {
        const g = new THREE.Group();
        const bodyMat = new THREE.MeshPhongMaterial({ color, ...noSpec });
        crateMats.push(bodyMat);
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 2.4), bodyMat);
        body.position.set(0, 1.2, 0); g.add(body);
        solid(2.75, 0.3, 2.75, C.white, 0, 2.5, 0, g);
        g.position.set(x, 0, z); scene.add(g);
    }
    /** 关卡色板：只在 levelId 变化时应用 */
    let paletteForLevel = 0;
    function applyPalette(snap: GameSnapshot): void {
        if (paletteForLevel === snap.levelId) return;
        paletteForLevel = snap.levelId;
        const p = snap.levelPalette;
        renderer.setClearColor(new THREE.Color(p.bg), 1);
        roadMat.color.set(p.road);
        dashMat.color.set(p.line);
        const r = new THREE.Color(p.edgeRed), w = new THREE.Color(p.edgeWhite);
        let idx = 0;
        for (let k = 0; k < N_SEG; k += 1) {
            for (const c of [k % 2 === 0 ? r : w, k % 2 === 0 ? w : r]) {
                edgeMesh.setColorAt(idx, c); idx += 1;
            }
        }
        edgeMesh.instanceColor!.needsUpdate = true;
        for (const mat of crateMats) mat.color.set(p.line);
    }

    /* ---- 炮台 ---- */
    const turret = new THREE.Group();
    turret.position.set(0, 0.3, BALANCE.turretZ);
    scene.add(turret);
    flat(9, 0.3, 9, C.line, 0, 0.3, BALANCE.turretZ);
    flat(8.2, 0.32, 8.2, C.pad, 0, 0.31, BALANCE.turretZ);
    solid(3.6, 1.2, 3.6, C.track, -1.5, 0.8, 0, turret);
    solid(3.6, 1.2, 3.6, C.track, 1.5, 0.8, 0, turret);
    const gunHead = new THREE.Group();
    gunHead.position.set(0, 1.9, 0); turret.add(gunHead);
    solid(2.6, 1.2, 2.6, C.olive, 0, 0, 0.3, gunHead);
    const barrelGroup = new THREE.Group(); gunHead.add(barrelGroup);
    const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 6),
        new THREE.MeshBasicMaterial({ color: 0xffd75e, transparent: true, opacity: 0.95 }));
    muzzleFlash.rotation.x = -Math.PI / 2;
    muzzleFlash.position.set(0, 0.2, -4.1);
    muzzleFlash.visible = false; gunHead.add(muzzleFlash);
    let barrelLenSig = '';
    const rebuildBarrels = (n: number, speedLevel = 0, shotgun = false): void => {
        const sig = `${n}:${speedLevel}:${shotgun ? 1 : 0}`;
        if (sig === barrelLenSig) return;
        barrelLenSig = sig;
        barrelGroup.clear();
        if (shotgun) {
            // 霰弹模式：两根粗短管 + 橙色大枪口
            for (const x of [-0.22, 0.22]) {
                solid(0.34, 0.34, 2.2, '#3a2a1a', x, 0.2, -1.5, barrelGroup);
                solid(0.5, 0.5, 0.4, '#ff7a3a', x, 0.2, -2.7, barrelGroup);
            }
            return;
        }
        // 高压膛线：每级枪管加长 0.45
        const len = 3.2 + speedLevel * 0.45;
        for (let i = 0; i < n; i += 1) {
            const x = (i - (n - 1) / 2) * 0.32;
            solid(0.2, 0.2, len, C.track, x, 0.2, -len / 2 - 0.4, barrelGroup);
            solid(0.36, 0.36, 0.5, C.line, x, 0.2, -len - 0.55, barrelGroup);
        }
    };
    rebuildBarrels(WEAPON_BASE.barrels);

    /* ---- 升级可视化配件：levels 变化时重建（视觉跟数值走） ---- */
    const attachGroup = new THREE.Group();
    gunHead.add(attachGroup);
    let attachSig = '';
    const rebuildAttachments = (levels: Record<string, number>): void => {
        const sig = JSON.stringify(levels);
        if (sig === attachSig) return;
        attachSig = sig;
        attachGroup.clear();
        // 高速枪机：枪塔两侧散热片（每级一对）
        const fins = levels['rate'] ?? 0;
        for (let i = 0; i < fins; i += 1) {
            const x = 1.42 + i * 0.12;
            solid(0.14, 0.9 - i * 0.12, 1.6, C.line, x, 0.1, 0.2, attachGroup);
            solid(0.14, 0.9 - i * 0.12, 1.6, C.line, -x, 0.1, 0.2, attachGroup);
        }
        // 贯穿弹头：枪塔前尖锥钻头
        if ((levels['pierce'] ?? 0) > 0) {
            const drill = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.1, 4),
                new THREE.MeshPhongMaterial({ color: '#c7ced2', ...noSpec }));
            drill.rotation.x = -Math.PI / 2;
            drill.position.set(0, 0.1, -1.9);
            attachGroup.add(drill);
        }
        // 幸运弹：枪塔顶金色水晶（等级越高越多）
        const crystals = levels['crit'] ?? 0;
        for (let i = 0; i < crystals; i += 1) {
            const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22),
                new THREE.MeshBasicMaterial({ color: 0xffd75e }));
            gem.position.set((i - (crystals - 1) / 2) * 0.4, 0.85, 0.3);
            attachGroup.add(gem);
        }
        // 弹片风暴：枪塔后挂弹药箱
        if ((levels['shrapnel'] ?? 0) > 0) {
            solid(0.7, 0.5, 0.7, '#7a2b22', 0, 0.5, 1.5, attachGroup);
            solid(0.8, 0.12, 0.8, C.line, 0, 0.8, 1.5, attachGroup);
        }
        // 磁力弹道：枪塔前部环形磁铁
        if ((levels['magnet'] ?? 0) > 0) {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.09, 8, 20),
                new THREE.MeshPhongMaterial({ color: '#d6ecff', ...noSpec }));
            ring.position.set(0, 0.35, -1.2);
            attachGroup.add(ring);
        }
    };
    rebuildAttachments({});

    /* ---- 敌人 InstancedMesh（基础部件 + 标识部件） ---- */
    const zMeshes: Record<string, THREE.InstancedMesh> = {};
    const baseColors: Record<string, THREE.Color> = {};
    for (const part of Z_ORDER) {
        const def = Z_PART[part]!;
        baseColors[part] = new THREE.Color(def.color);
        const mat = def.basic ? new THREE.MeshBasicMaterial({ color: 0xffffff })
            : new THREE.MeshPhongMaterial({ color: 0xffffff, ...noSpec });
        const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(...def.size), mat, BALANCE.maxZombies);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BALANCE.maxZombies * 3).fill(1), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; mesh.count = 0;
        scene.add(mesh); zMeshes[part] = mesh;
    }
    const outlineMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { uT: { value: 0.035 } },
        vertexShader: `uniform float uT; void main(){ vec4 wp = instanceMatrix * vec4(position + normal * uT, 1.0); gl_Position = projectionMatrix * modelViewMatrix * wp; }`,
        fragmentShader: `void main(){ gl_FragColor = vec4(0.02,0.014,0.011,1.0); }`,
    });
    const zOutlines: Record<string, THREE.InstancedMesh> = {};
    for (const part of Z_ORDER) {
        if (Z_PART[part]!.basic) continue;
        const mesh = new THREE.InstancedMesh(zMeshes[part]!.geometry, outlineMat, BALANCE.maxZombies);
        mesh.instanceMatrix = zMeshes[part]!.instanceMatrix;
        mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh);
        zOutlines[part] = mesh;
    }

    /* ---- 精英标记：头顶悬浮菱形 + 光环，颜色按词条；非精英写零矩阵隐藏 ---- */
    const eliteMark = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(0.26),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
        BALANCE.maxZombies,
    );
    eliteMark.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    eliteMark.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BALANCE.maxZombies * 3).fill(1), 3);
    eliteMark.instanceColor.setUsage(THREE.DynamicDrawUsage);
    eliteMark.frustumCulled = false;
    eliteMark.count = 0;
    scene.add(eliteMark);

    /* ---- 毒区贴地圆（少量，非实例；最多同时 8 个） ---- */
    const toxicPools: { mesh: THREE.Mesh; life: number }[] = [];
    const toxicGeo = new THREE.CircleGeometry(1.8, 16);
    const toxicMat = new THREE.MeshBasicMaterial({ color: 0x9ad83c, transparent: true, opacity: 0.3, depthWrite: false });
    function addToxicPool(x: number, z: number, life: number): void {
        const mesh = new THREE.Mesh(toxicGeo, toxicMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, 0.07, z);
        scene.add(mesh);
        toxicPools.push({ mesh, life });
    }

    const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion(), _scl = new THREE.Vector3();
    const _rootEuler = new THREE.Euler(), _localEuler = new THREE.Euler();
    const _root = new THREE.Matrix4(), _local = new THREE.Matrix4(), _mat = new THREE.Matrix4();
    const _col = new THREE.Color(), _v3 = new THREE.Vector3();
    const typeColors = new Map<string, { skin: THREE.Color; body: THREE.Color; accent: THREE.Color }>();
    for (const type of [...ENEMY_TYPES, BOSS_TYPE]) {
        typeColors.set(type.id, { skin: new THREE.Color(type.skin), body: new THREE.Color(type.body), accent: new THREE.Color(type.accent) });
    }

    function writeZombie(z: Zombie): void {
        const wob = Math.sin(z.phase * 0.5);
        const dying = z.dying > 0 ? 1 - z.dying / 0.36 : 0;
        const colors = typeColors.get(z.type.id)!;
        // 冰冻：姿态锁死 + 整体染冰蓝（不动也不变色的话玩家以为卡帧了）
        const iceMix = frozenNow && z.dying <= 0 ? 0.55 : 0;
        _rootEuler.set(0.12 - dying * 1.6, z.face + (frozenNow ? 0 : wob * 0.06), frozenNow ? 0 : wob * 0.07 + (z.flash > 0 ? 0.13 : 0));
        _quat.setFromEuler(_rootEuler);
        _scl.setScalar(z.type.scale * (z.mini ? 0.6 : 1) * (1 - dying * 0.14));
        _root.compose(_pos.set(z.x, -dying * 0.4, z.z), _quat, _scl);
        const legSwing = frozenNow ? 0 : Math.sin(z.phase) * 0.55;
        const flashMix = z.flash > 0 ? 0.9 : 0;
        for (const part of Z_ORDER) {
            const def = Z_PART[part]!;
            const visible = !def.only || def.only.includes(z.type.trait);
            if (!visible || (part === 'shield' && z.shield <= 0)) {
                zMeshes[part]!.setMatrixAt(z.slot, HIDDEN);
                continue;
            }
            let rx = 0, rz = 0;
            if (frozenNow) { rx = 0; rz = 0; }
            else if (part === 'legL') rx = legSwing;
            else if (part === 'legR') rx = -legSwing;
            else if (part.startsWith('arm') || part.startsWith('hand')) rx = -0.24 + Math.sin(z.phase + (part.endsWith('L') ? 1 : 2)) * 0.15;
            if (!frozenNow && FACE_PARTS.has(part)) rz = Math.sin(z.phase * 0.33) * 0.13;
            _localEuler.set(rx, 0, rz);
            _local.makeRotationFromEuler(_localEuler);
            _local.setPosition(def.pivot[0], def.pivot[1], def.pivot[2]);
            _mat.multiplyMatrices(_root, _local);
            zMeshes[part]!.setMatrixAt(z.slot, _mat);
            if (def.colorFrom === 'skin') _col.copy(colors.skin);
            else if (def.colorFrom === 'body') _col.copy(colors.body);
            else if (def.colorFrom === 'accent') _col.copy(colors.accent);
            else _col.copy(baseColors[part]!);
            if (iceMix) _col.lerp(ICE, iceMix);
            if (flashMix) _col.lerp(WHITE, flashMix);
            zMeshes[part]!.setColorAt(z.slot, _col);
        }
    }

    let zombies: Zombie[] = [];
    let liveCount = 0;
    /** 当前场景对应的对局序号；与 snap.runId 不一致时清空所有 3D 实体 */
    let sceneRunId = -1;
    /** restart / begin-game 后清场：不残留僵尸、子弹、酸弹、技能箱、毒区 */
    function resetSceneEntities(): void {
        for (const b of bullets) scene.remove(b.mesh);
        for (const sp of spits) scene.remove(sp.mesh);
        for (const pk of pickups) scene.remove(pk.mesh);
        for (const pool of toxicPools) scene.remove(pool.mesh);
        bullets.length = 0;
        spits.length = 0;
        pickups.length = 0;
        toxicPools.length = 0;
        zombies = [];
        liveCount = 0;
        firing = false;
        fireT = 0;
        spawnT = 0;
        hitStop = 0;
        shake = 0;
        recoil = 0;
        flashT = 0;
        muzzleFlash.visible = false;
        lastWave = 0;
        bossSpawnedForWave = 0;
        rushAnnouncedFor = 0;
        flushZombies();
    }
    function pickEnemyType(wave: number, weightMul: Record<string, number> = {}): EnemyType {
        const pool = enemiesForWave(wave);
        const weighted = pool.map((t) => ({ t, w: t.weight * (weightMul[t.id] ?? 1) }));
        const total = weighted.reduce((sum, e) => sum + e.w, 0);
        const roll = Math.random() * total;
        let acc = 0;
        for (const e of weighted) { acc += e.w; if (roll < acc) return e.t; }
        return pool[0]!;
    }
    function makeZombie(type: EnemyType, x: number, zPos: number, hp?: number, mini = false, wave = 1,
        hpMul = 1, speedMul = 1): Zombie | null {
        if (liveCount >= BALANCE.maxZombies) return null;
        // 精英词条：第 ELITE_MIN_WAVE 波起小怪可抽 1 个，第 8 波起可叠 2 个；BOSS/迷你怪不抽
        let affix: EliteAffix | null = null;
        if (!mini && type.trait !== 'boss' && wave >= (ELITE_AFFIXES[0]?.minWave ?? 99)) {
            const maxStacks = wave >= 8 ? 2 : 1;
            const stackCount = 1 + Math.floor(Math.random() * (maxStacks > 1 ? 2 : 1));
            const pool = ELITE_AFFIXES.filter((a) => a.minWave <= wave);
            if (pool.length > 0 && Math.random() < 0.28) {
                const picks: EliteAffix[] = [];
                for (let i = 0; i < stackCount && pool.length > 0; i += 1) {
                    const total = pool.reduce((s, a) => s + a.weight, 0);
                    const roll = Math.random() * total;
                    let acc = 0;
                    for (const a of pool) {
                        acc += a.weight;
                        if (roll < acc) { picks.push(a); break; }
                    }
                }
                affix = picks[0] ?? null;
            }
        }
        let maxHp = hp ?? Math.ceil(type.hp * hpMul);
        let speed = (type.speedMin + Math.random() * (type.speedMax - type.speedMin)) * speedMul;
        let shield = type.trait === 'shielded' ? Math.round(type.mechanic) : 0;
        if (affix) {
            maxHp = Math.ceil(maxHp * affix.hpMul);
            speed *= affix.speedMul;
            shield += affix.shieldAdd;
        }
        const zombie: Zombie = {
            slot: 0, type, x, z: zPos, hp: maxHp, maxHp,
            speed,
            shield,
            summonT: type.trait === 'boss' ? type.mechanic : 0,
            spitT: type.trait === 'boss' ? BALANCE.bossSpitInterval
                : type.trait === 'bomber' ? type.mechanic * (0.7 + Math.random() * 0.6) : 0,
            enraged: false,
            dashT: 0,
            dashed: false,
            passengers: type.trait === 'hauler' ? Math.max(0, Math.round(type.mechanic)) : 0,
            face: (Math.random() - 0.5) * 0.35, phase: Math.random() * 10, seed: Math.random() * 10,
            flash: 0, stagger: 0, kbCd: 0, dying: 0, dead: false, mini,
            affix,
            venomous: type.trait === 'toxic' || affix?.id === 'venom',
            regenT: 2,
        };
        liveCount += 1;
        return zombie;
    }
    const _em = new THREE.Matrix4(), _eq = new THREE.Quaternion(), _ep = new THREE.Vector3();
    function flushZombies(): void {
        let n = 0;
        for (const z of zombies) {
            if (z.dead) continue;
            z.slot = n; writeZombie(z);
            if (z.affix) {
                _ep.set(z.x, 3.25 * z.type.scale + Math.sin(z.phase * 2) * 0.12, z.z);
                _eq.setFromEuler(_rootEuler.set(0, z.phase, Math.PI / 4));
                _em.compose(_ep, _eq, _scl.setScalar(z.type.scale));
                eliteMark.setMatrixAt(n, _em);
                eliteMark.setColorAt(n, new THREE.Color(z.affix.color));
            } else {
                eliteMark.setMatrixAt(n, HIDDEN);
            }
            n += 1;
        }
        for (const part of Z_ORDER) {
            const mesh = zMeshes[part]!;
            mesh.count = n;
            mesh.instanceMatrix.needsUpdate = true;
            mesh.instanceColor!.needsUpdate = true;
            if (zOutlines[part]) zOutlines[part]!.count = n;
        }
        eliteMark.count = n;
        eliteMark.instanceMatrix.needsUpdate = true;
        eliteMark.instanceColor!.needsUpdate = true;
        liveCount = n;
    }

    /* ---- 子弹 / 粒子 ---- */
    const bullets: Bullet[] = [];
    const BULLET_GEO = new THREE.BoxGeometry(0.16, 0.16, 0.95);
    const FRAG_GEO = new THREE.BoxGeometry(0.3, 0.3, 0.3);
    const SHRAPNEL_GEO = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const shrapnelMat = new THREE.MeshBasicMaterial({ color: 0xff9a3a });
    const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffd75e });
    const bulletCritMat = new THREE.MeshBasicMaterial({ color: 0xff5a2a });
    const fragMats = [0x8fb56a, 0x4a6b3a, 0x7a2b22].map((c) => new THREE.MeshBasicMaterial({ color: c }));
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe36e });

    const aimPoint = new THREE.Vector3(0, 0, BALANCE.aimZ);
    const muzzleWorld = new THREE.Vector3();
    let firing = false, fireT = 0, spawnT = 0;
    let recoil = 0, shake = 0, hitStop = 0, flashT = 0;

    /* ---- BOSS 酸弹：朝炮台飞来的弧线球，命中扣血 + 短暂毒区减速 ----
       这是 BOSS 唯一能主动伤到玩家的手段，也是它「有压迫感」的核心。
       关键设计：酸弹是抛体（有独立的 y 轴抛物线），从 BOSS 头顶高高飞起再砸下来，
       不在玩家压枪的那条直线上——所以玩家不能靠"顺手"打掉它，
       必须专门把准星甩到酸弹所在的空中位置才能拦截。 */
    type Spit = { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; arc: number };
    const spits: Spit[] = [];
    const SPIT_GEO = new THREE.SphereGeometry(0.46, 10, 8);
    const spitMat = new THREE.MeshBasicMaterial({ color: 0xc8ff4a });
    function fireSpit(from: THREE.Vector3): void {
        const mesh = new THREE.Mesh(SPIT_GEO, spitMat);
        mesh.position.copy(from);
        scene.add(mesh);
        const to = new THREE.Vector3((Math.random() - 0.5) * 3, 1.2, turret.position.z - 3);
        const dist = to.distanceTo(from);
        spits.push({ mesh, from: from.clone(), to, t: 0, dur: dist / BALANCE.bossSpitSpeed,
            arc: 5.5 + Math.random() * 1.5 });
        onSfx?.('boss');
        onFloatText?.(project(from.x, from.y + 2.4, from.z), '⚠ 酸弹！', '#c8ff4a', 26);
    }
    /** 酸弹在 t∈[0,1] 的位置：水平线性插值 + 抛物线抬升 */
    function spitPos(sp: Spit, out: THREE.Vector3): THREE.Vector3 {
        const k = Math.min(1, sp.t);
        out.lerpVectors(sp.from, sp.to, k);
        out.y += sp.arc * Math.sin(Math.PI * k);   // 最高点约 from.y + arc
        return out;
    }
    const _spitPos = new THREE.Vector3();
    /** 冰冻是否生效（写实例颜色时给僵尸染冰蓝，让"冻住了"看得见） */
    let frozenNow = false;
    const ICE = new THREE.Color('#9fd8ff');
    /** 波次驱动：当前波是否已刷过 BOSS、上一帧的 wave 号 */
    let bossSpawnedForWave = 0;
    let lastWave = 0;
    let rushAnnouncedFor = 0;
    /** 开火瞬间锁定的射击方向；连续射击期间不受枪口插值影响 */
    const aimDir = new THREE.Vector3(0, 0, -1);
    const rightDir = new THREE.Vector3(1, 0, 0);

    function shoot(snap: GameSnapshot): void {
        const quat = gunHead.getWorldQuaternion(new THREE.Quaternion());
        muzzleWorld.copy(turret.position).add(new THREE.Vector3(0, 1.9, -3.6).applyQuaternion(quat));
        // 弹道直指瞄准点（3D 含纵向）：指哪打哪
        aimDir.set(aimPoint.x - muzzleWorld.x, aimPoint.y - muzzleWorld.y + 0.6, aimPoint.z - muzzleWorld.z).normalize();
        rightDir.set(-aimDir.z, 0, aimDir.x).normalize();
        const mode = snap.modeConfig;
        const shotgun = snap.weaponMode === 'shotgun';
        const n = shotgun ? mode.pellets : snap.weapon.barrels;
        const spread = shotgun ? mode.spread : 0;
        const gap = shotgun ? 0.18 : 0.34;
        for (let i = 0; i < n; i += 1) {
            const crit = Math.random() < snap.weapon.crit;
            const mesh = new THREE.Mesh(BULLET_GEO, crit ? bulletCritMat : bulletMat);
            mesh.scale.setScalar((1 + snap.bulletSizeAdd * 0.8) * (shotgun ? 1.3 : 1));
            const offset = (i - (n - 1) / 2) * gap;
            mesh.position.copy(muzzleWorld)
                .addScaledVector(rightDir, offset)
                .add(new THREE.Vector3(0, 0.2, 0));
            const dir = aimDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (i - (n - 1) / 2) * spread);
            mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
            scene.add(mesh);
            bullets.push({ mesh, v: dir.multiplyScalar(snap.weapon.speed * mode.speedMul),
                dmg: snap.weapon.damage * mode.dmgMul * (crit ? snap.critMultiplier : 1), crit,
                left: snap.weapon.pierce, hit: new Set(), frag: false,
                magnet: snap.weapon.magnet, shrapnel: snap.weapon.shrapnel,
                prev: mesh.position.clone() });
        }
        muzzleFlash.visible = true;
        muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.6);
        flashT = 0.045; recoil = 0.4;
        onSfx?.('shoot');
        onCrosshair?.(lastAimScreen.x, lastAimScreen.y, true);
    }
    function burst(z: Zombie): void {
        const colors = typeColors.get(z.type.id)!;
        for (let i = 0; i < (z.type.trait === 'boss' ? 20 : 8); i += 1) {
            const mat = i % 3 === 0 ? new THREE.MeshBasicMaterial({ color: colors.accent })
                : fragMats[i % fragMats.length]!;
            const mesh = new THREE.Mesh(FRAG_GEO, mat);
            mesh.position.set(z.x, 1.2 + Math.random() * 1.2, z.z);
            mesh.scale.setScalar(0.6 + Math.random() * 0.9);
            scene.add(mesh);
            bullets.push({ mesh, frag: true, life: 0.5 + Math.random() * 0.4, spin: (Math.random() - 0.5) * 18, g: 20,
                v: new THREE.Vector3((Math.random() - 0.5) * 7, 3 + Math.random() * 6, (Math.random() - 0.5) * 6 - 1),
                dmg: 0, crit: false, left: 0, hit: new Set(), prev: mesh.position.clone() });
        }
    }
    function sparks(x: number, y: number, z: number, crit: boolean): void {
        for (let i = 0; i < (crit ? 7 : 4); i += 1) {
            const mesh = new THREE.Mesh(FRAG_GEO, sparkMat);
            mesh.position.set(x, y, z);
            mesh.scale.setScalar(0.16 + Math.random() * 0.18);
            scene.add(mesh);
            bullets.push({ mesh, frag: true, life: 0.14 + Math.random() * 0.12, spin: 20, g: 10,
                v: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.2) * 7, (Math.random() - 0.5) * 9),
                dmg: 0, crit: false, left: 0, hit: new Set(), prev: mesh.position.clone() });
        }
    }
    function removeBullet(index: number): void {
        const b = bullets[index]!;
        scene.remove(b.mesh);
        bullets.splice(index, 1);
    }
    /** 弹片风暴：致命弹片向四周溅射，命中僵尸造成一半伤害 */
    function fireShrapnel(x: number, y: number, z: number, count: number, dmg: number): void {
        for (let i = 0; i < count; i += 1) {
            const mesh = new THREE.Mesh(SHRAPNEL_GEO, shrapnelMat);
            mesh.position.set(x, y, z);
            const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
            const v = new THREE.Vector3(Math.cos(ang) * 14, 0.5, Math.sin(ang) * 14);
            scene.add(mesh);
            bullets.push({ mesh, v, dmg: Math.max(1, Math.ceil(dmg * 0.5)), crit: false,
                left: 0, hit: new Set(), frag: false, isShrapnel: true, prev: mesh.position.clone() });
        }
    }

    const lastAimScreen = { x: 0, y: 0 };
    let aimScreenValid = false;
    const raycaster = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ndc = new THREE.Vector2();
    /** 屏幕指针 → NDC → 射线 → 与地面平面求交 = 真·指哪打哪的 3D 瞄准点。
        相机每帧有震屏偏移，所以坐标在 update 里每帧重算。 */
    function setAimFromScreen(clientX: number, clientY: number): void {
        lastAimScreen.x = clientX; lastAimScreen.y = clientY;
        aimScreenValid = true;
        onCrosshair?.(clientX, clientY, false);
    }
    function updateAimPoint(): void {
        if (!aimScreenValid) return;
        const rect = renderer.domElement.getBoundingClientRect();
        ndc.set(((lastAimScreen.x - rect.left) / rect.width) * 2 - 1,
            -((lastAimScreen.y - rect.top) / rect.height) * 2 + 1);
        camera.updateMatrixWorld();
        raycaster.setFromCamera(ndc, camera);
        // 射线与地面求交；朝上打不到地面时退回固定远点
        const hit = raycaster.ray.intersectPlane(groundPlane, aimPoint);
        if (!hit) aimPoint.set(aimPoint.x, 0, -40);
        aimPoint.x = THREE.MathUtils.clamp(aimPoint.x, -6.5, 6.5);
        aimPoint.z = THREE.MathUtils.clamp(aimPoint.z, -75, BALANCE.turretZ - 4);
    }
    function project(x: number, y: number, z: number): { x: number; y: number } {
        camera.updateMatrixWorld();
        _v3.set(x, y, z).project(camera);
        const rect = renderer.domElement.getBoundingClientRect();
        return { x: rect.left + (_v3.x * 0.5 + 0.5) * rect.width, y: rect.top + (-_v3.y * 0.5 + 0.5) * rect.height };
    }

    /** 击杀一只怪：结算规则 + 触发它的死亡机制（wave/hpMul 给驮尸弹出的卫兵用） */
    function killZombie(z: Zombie, crit: boolean, wave = 1, enemyHpMul = 1): void {
        z.dying = 0.36;
        burst(z);
        const isBoss = z.type.trait === 'boss';
        const expMul = z.affix?.expMul ?? 1;
        const goldMul = z.affix?.goldMul ?? 1;
        const gold = Math.round((isBoss ? BALANCE.bossGold
            : BALANCE.goldMin + Math.floor(Math.random() * (BALANCE.goldMax - BALANCE.goldMin + 1))) * goldMul);
        runtime.dispatch({ type: 'kill', payload: { exp: z.type.exp * expMul, boss: isBoss, gold } });
        if (isBoss) runtime.dispatch({ type: 'boss-killed' });
        hitStop = crit ? 0.055 : 0.03;
        shake = Math.max(shake, isBoss ? 0.9 : 0.55);
        onFlash?.(crit || isBoss ? 0.2 : 0.1);
        onSfx?.(isBoss ? 'boss' : 'kill');
        const p = project(z.x, 3.4, z.z);
        if (z.affix) {
            onFloatText?.(p, `${z.affix.icon} ${z.affix.name}击破 ×${expMul}`, z.affix.color, 28);
        }
        if (z.venomous) {
            addToxicPool(z.x, z.z, BALANCE.toxicDuration);
            runtime.dispatch({ type: 'toxic', payload: { seconds: BALANCE.toxicDuration } });
            if (!z.affix) onFloatText?.(p, '毒雾！', '#c8ff4a', 26);
        } else if (z.type.trait === 'splitter' && !z.mini) {
            for (let i = 0; i < Math.round(z.type.mechanic); i += 1) {
                const mini = makeZombie(ENEMY_TYPES[0]!, z.x + (i === 0 ? -0.8 : 0.8), z.z - 0.5, 1, true);
                if (mini) zombies.push(mini);
            }
            onFloatText?.(p, '裂变 ×2', '#e8b9ff', 26);
        } else if (z.type.trait === 'hauler' && z.passengers > 0 && !z.mini) {
            // 驮尸死亡：背上驮的盾卫逐个弹出（带各自护盾，立刻参与围攻）
            const shieldType = ENEMY_TYPES.find((e) => e.id === 'shield')!;
            for (let i = 0; i < z.passengers; i += 1) {
                const side = i === 0 ? -1 : 1;
                const passenger = makeZombie(shieldType, z.x + side * 0.9, z.z - 0.8,
                    undefined, false, wave, enemyHpMul, 1);
                if (passenger) { passenger.face += side * 0.3; zombies.push(passenger); }
            }
            onFloatText?.(p, `驮卫 ×${z.passengers} 脱离！`, '#e0c0ff', 28);
        } else if (isBoss) {
            onFloatText?.(p, 'BOSS 击破！', '#ffd05a', 34);
            spawnPickup(z.x, z.z);
        }
    }

    /* ---- BOSS 掉落技能箱：旋转悬浮，子弹命中拾取 ---- */
    type Pickup = { mesh: THREE.Group; skill: 'freeze-all' | 'rampage'; x: number; z: number; t: number };
    const pickups: Pickup[] = [];
    const SKILLS: readonly Pickup['skill'][] = ['freeze-all', 'rampage'];
    function spawnPickup(x: number, z: number): void {
        const g = new THREE.Group();
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9),
            new THREE.MeshPhongMaterial({ color: '#ffd05a', ...noSpec }));
        box.position.y = 1;
        g.add(box);
        const glow = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1),
            new THREE.MeshBasicMaterial({ color: 0xfff4d0, transparent: true, opacity: 0.25 }));
        glow.position.y = 1;
        g.add(glow);
        g.position.set(THREE.MathUtils.clamp(x, -4, 4), 0, THREE.MathUtils.clamp(z, -30, 30));
        scene.add(g);
        pickups.push({ mesh: g, skill: SKILLS[Math.floor(Math.random() * SKILLS.length)]!, x: g.position.x, z: g.position.z, t: 0 });
    }

    /* ---- 每帧 ---- */
    function update(rawDt: number): void {
        const snap = runtime.getSnapshot();
        applyPalette(snap);
        // 重开 / 换关：domain 的 runId 变了，场景必须清空所有残留实体
        if (snap.runId !== sceneRunId) {
            sceneRunId = snap.runId;
            resetSceneEntities();
        }
        if (snap.paused || snap.gameOver) {
            setCamera(camera, 0, 0);
            flushZombies();
            return;
        }
        // 冰冻道具：只冻僵尸（玩家仍可开火/瞄准/拾取），僵尸推进与刷怪暂停
        const frozen = snap.freezeTime > 0;
        frozenNow = frozen;
        let dt = Math.min(rawDt, 0.05);
        if (hitStop > 0) { hitStop -= rawDt; dt *= 0.1; }

        // 波次切换：清场、重置刷怪计时、播提示音
        if (snap.wave !== lastWave) {
            lastWave = snap.wave;
            spawnT = 0;
            bossSpawnedForWave = 0;
            onSfx?.('wave');
            const p = project(0, 4, 20);
            onFloatText?.(p, snap.waveBoss ? `WAVE ${snap.wave} · BOSS` : `WAVE ${snap.wave}`, '#f0ac1e', 32);
        }

        rebuildBarrels(snap.weapon.barrels, snap.levels['speed'] ?? 0, snap.weaponMode === 'shotgun');
        rebuildAttachments(snap.levels);
        updateAimPoint();
        const dx = aimPoint.x - turret.position.x;
        const dz = aimPoint.z - (turret.position.z - 3.6);
        // 枪口近乎即转（跟手），只留极小平滑消抖
        gunHead.rotation.y += (Math.atan2(-dx, -dz) - gunHead.rotation.y) * Math.min(1, dt * 40);
        recoil = Math.max(0, recoil - dt * 4);
        gunHead.position.z = recoil * 0.5;
        if (flashT > 0) { flashT -= dt; if (flashT <= 0) muzzleFlash.visible = false; }

        fireT -= dt;
        if (firing && fireT <= 0) {
            shoot(snap);
            fireT = snap.weapon.rate * snap.modeConfig.rateMul * snap.fireRateMultiplier * snap.rampageMultiplier;
        }

        // 毒区圆衰减
        for (let i = toxicPools.length - 1; i >= 0; i -= 1) {
            const pool = toxicPools[i]!;
            pool.life -= dt;
            (pool.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, pool.life / BALANCE.toxicDuration * 0.3);
            if (pool.life <= 0) { scene.remove(pool.mesh); toxicPools.splice(i, 1); }
        }

        // 波间喘息/波次已完成：停刷怪；BOSS 波只刷一次本体
        // 尸潮冲锋：rushStartWave 起每 rushEvery 波，本波中途开一次 4 秒全疾行尸密集冲锋
        const rushWave = snap.wave >= BALANCE.rushStartWave
            && (snap.wave - BALANCE.rushStartWave) % BALANCE.rushEvery === 0;
        const rushActive = rushWave && !snap.waveBoss
            && snap.waveBreak <= 0
            && snap.waveKills >= Math.floor(snap.waveTarget * 0.4)
            && snap.waveKills < snap.waveTarget;
        const spawnIntervalNow = rushActive ? BALANCE.rushInterval : snap.spawnInterval * snap.daily.spawnMul;
        const canSpawn = !frozen && snap.waveBreak <= 0 && (snap.waveKills < snap.waveTarget || rushActive);
        if (canSpawn) {
            spawnT -= dt;
            if (spawnT <= 0) {
                spawnT = spawnIntervalNow;
                const batch = rushActive ? 2 : snap.spawnBatch;
                if (rushActive && rushAnnouncedFor !== snap.wave) {
                    rushAnnouncedFor = snap.wave;
                    const p = project(0, 4, 15);
                    onFloatText?.(p, '⚠ 尸潮冲锋！', '#ff5a2a', 34);
                    onSfx?.('boss');
                }
                for (let i = 0; i < batch; i += 1) {
                    const type = rushActive ? ENEMY_TYPES[1]! : pickEnemyType(snap.wave, snap.levelWeightMul);
                    const z = makeZombie(type, (Math.random() - 0.5) * BALANCE.spawnX,
                        BALANCE.spawnZNear - Math.random() * (BALANCE.spawnZNear - BALANCE.spawnZFar),
                        undefined, false, snap.wave, snap.enemyHpMul, snap.enemySpeedMul * snap.zombieSpeedMul);
                    if (z) zombies.push(z);
                }
            }
        }
        if (snap.waveBoss && bossSpawnedForWave !== snap.wave && snap.waveBreak <= 0) {
            const boss = makeZombie(BOSS_TYPE, 0, BALANCE.spawnZFar, snap.bossMaxHp);
            if (boss) { zombies.push(boss); bossSpawnedForWave = snap.wave; onSfx?.('boss'); }
        }

        for (const z of zombies) {
            if (z.dead) continue;
            if (z.flash > 0) z.flash -= dt;
            // 冰冻：僵尸完全静止（动画/推进/召唤/回血全停），受击硬直与死亡动画照常
            if (frozen && z.dying <= 0) continue;
            const isBoss = z.type.trait === 'boss';
            // 受击抖动只是外观；击退冷却单独走。
            // 旧实现把 stagger 当成定身，且 stagger(0.13s) > 射击间隔(0.0625s) → 永久静止。
            if (z.stagger > 0) z.stagger -= dt;
            if (z.kbCd > 0) z.kbCd -= dt;
            if (z.dying > 0) { z.dying -= dt; if (z.dying <= 0) z.dead = true; continue; }
            // BOSS 狂暴：半血后提速冲锋，召唤/吐酸也加速
            if (isBoss && !z.enraged && z.hp <= z.maxHp * BALANCE.bossEnrageAt) {
                z.enraged = true;
                const p = project(z.x, 4.2, z.z);
                onFloatText?.(p, '👑 领主狂暴！', '#ff5a2a', 36);
                onFlash?.(0.3); onSfx?.('boss');
                shake = Math.max(shake, 0.8);
            }
            const enrageSpeed = z.enraged ? 1.7 : 1;
            /* —— 新三怪行为 —— */
            // 投弹尸：蹲在远处（不再推进），周期性朝炮台扔抛物线弹
            if (z.type.trait === 'bomber') {
                z.spitT -= dt;
                if (z.spitT <= 0) {
                    z.spitT = z.type.mechanic;
                    const from = new THREE.Vector3(z.x + (Math.random() - 0.5) * BALANCE.bomberScatter,
                        1.6, z.z);
                    const to = new THREE.Vector3((Math.random() - 0.5) * 3, 1.2, turret.position.z - 3);
                    const dist = to.distanceTo(from);
                    spits.push({ mesh: (() => {
                        const m = new THREE.Mesh(SPIT_GEO, spitMat);
                        m.position.copy(from);
                        scene.add(m);
                        return m;
                    })(), from, to, t: 0, dur: dist / BALANCE.bossSpitSpeed * 1.3, arc: 4.5 + Math.random() * 1.5 });
                    onFloatText?.(project(z.x, 2.4, z.z), '⚠ 投弹！', '#ffd05a', 26);
                    onSfx?.('boss');
                }
                // 蹲坑：只左右小幅度踱步，不推进（z 不变）
                z.x += Math.sin(z.phase * 0.5 + z.seed) * 0.8 * dt;
                z.phase += dt * (7 + z.speed);
                continue;
            }
            // 冲锋尸：进入 mechanic 距离后起跑一次，冲刺期间霸体
            if (z.type.trait === 'charger' && !z.dashed && z.dashT <= 0
                && z.z > turret.position.z + z.type.mechanic) {
                z.dashed = true;
                z.dashT = BALANCE.chargerDashTime;
                const p = project(z.x, 3.2, z.z);
                onFloatText?.(p, '⚡ 冲锋！', '#ff7a3a', 30);
                onSfx?.('boss');
            }
            const dashMul = z.dashT > 0 ? BALANCE.chargerDashMul : 1;
            if (z.dashT > 0) z.dashT -= dt;
            // 受击只做视觉抖动，不再把速度归零（否则高射速武器能永久锁怪）
            const speed = z.speed * enrageSpeed * dashMul * (0.85 + 0.15 * Math.sin(z.phase * 0.7));
            z.z += speed * dt;
            z.x += Math.sin(z.phase * 0.31 + z.seed) * (isBoss ? 0.2 : 0.45) * dt;
            z.phase += dt * (7 + z.speed);
            // 嗜血词条：每 2 秒回 5% 血，逼玩家优先击杀
            if (z.affix?.id === 'vampire' && z.hp < z.maxHp) {
                z.regenT -= dt;
                if (z.regenT <= 0) {
                    z.regenT = 2;
                    z.hp = Math.min(z.maxHp, z.hp + z.maxHp * 0.05);
                    z.flash = 0.1;
                }
            }
            if (isBoss) {
                // 周期召唤小怪（狂暴后更频繁）
                z.summonT -= dt;
                if (z.summonT <= 0) {
                    z.summonT = BOSS_TYPE.mechanic * (z.enraged ? 0.55 : 1);
                    for (let i = 0; i < 2; i += 1) {
                        const minion = makeZombie(pickEnemyType(snap.wave, snap.levelWeightMul), (Math.random() - 0.5) * BALANCE.spawnX, z.z - 3,
                            undefined, false, snap.wave, snap.enemyHpMul, snap.enemySpeedMul * snap.zombieSpeedMul);
                        if (minion) zombies.push(minion);
                    }
                }
                // 周期吐酸：BOSS 唯一主动伤害手段
                z.spitT -= dt;
                if (z.spitT <= 0) {
                    z.spitT = BALANCE.bossSpitInterval * (z.enraged ? 0.6 : 1);
                    fireSpit(new THREE.Vector3(z.x, 2.6 * z.type.scale, z.z + 0.8));
                }
            }
            if (z.z > turret.position.z - 2) {
                z.dead = true;
                runtime.dispatch({ type: 'leak' });
                // 注意：不能写 firing = false —— 玩家按住不放时会一直开不了枪，
                // 必须松手再按才能恢复（真机上表现为"点一下就没反应了"）
                shake = 0.9; onFlash?.(0.3); onSfx?.('hurt');
            }
        }

        /* ---- BOSS 酸弹推进与命中：抛物线砸向炮台，命中扣血+毒区；玩家抬枪可拦截 ---- */
        for (let i = spits.length - 1; i >= 0; i -= 1) {
            const sp = spits[i]!;
            sp.t += dt / sp.dur;
            spitPos(sp, _spitPos);
            sp.mesh.position.copy(_spitPos);
            sp.mesh.rotation.y += dt * 6;
            let consumed = false;
            // 玩家子弹拦截：酸弹走空中抛物线，压枪打 BOSS 时不会顺路撞上，
            // 必须抬枪把准星甩到它身上才算拆掉。线段判定避免高速穿模。
            for (let bi = bullets.length - 1; bi >= 0 && !consumed; bi -= 1) {
                const b = bullets[bi]!;
                if (b.frag) continue;
                const prev = b.mesh.position.clone().addScaledVector(b.v, -dt);
                const dist = distancePointToSegment(sp.mesh.position, prev, b.mesh.position);
                if (dist < 1.2) {
                    sparks(sp.mesh.position.x, sp.mesh.position.y, sp.mesh.position.z, true);
                    onFloatText?.(project(sp.mesh.position.x, sp.mesh.position.y, sp.mesh.position.z), '酸弹拦截！', '#c8ff4a', 24);
                    onSfx?.('crit');
                    removeBullet(bi);
                    consumed = true;
                }
            }
            // 落地即命中炮台区域
            if (!consumed && (sp.t >= 1 || sp.mesh.position.z > turret.position.z - 4)) {
                runtime.dispatch({ type: 'boss-spit-hit' });
                onFloatText?.(project(sp.mesh.position.x, 3, sp.mesh.position.z), '💥 酸弹命中！', '#c8ff4a', 32);
                onFlash?.(0.4); onSfx?.('hurt');
                // 注意：不能写 firing = false —— 那会让玩家松手前一直开不了枪
                shake = Math.max(shake, 0.9);
                consumed = true;
            }
            if (consumed) {
                scene.remove(sp.mesh);
                spits.splice(i, 1);
            }
        }

        // 空间网格
        const grid = new Map<number, Zombie[]>();
        const key = (v: number): number => Math.floor(v / 2);
        for (const z of zombies) {
            if (z.dead || z.dying > 0) continue;
            for (const k of [key(z.z - 1), key(z.z), key(z.z + 1)]) {
                let arr = grid.get(k);
                if (!arr) { arr = []; grid.set(k, arr); }
                if (!arr.includes(z)) arr.push(z);
            }
        }

        for (let i = bullets.length - 1; i >= 0; i -= 1) {
            const b = bullets[i]!;
            if (b.frag) {
                b.life = (b.life ?? 0) - dt;
                b.v.y -= (b.g ?? 10) * dt;
                b.mesh.rotation.x += (b.spin ?? 0) * dt;
                b.mesh.rotation.y += (b.spin ?? 0) * 0.7 * dt;
                if (b.life <= 0 || b.mesh.position.y < 0.05) { removeBullet(i); continue; }
                b.mesh.position.addScaledVector(b.v, dt);
                continue;
            }
            // 磁力弹道：向子弹前方最近的存活目标缓慢转向
            if (b.magnet) {
                let best: Zombie | null = null;
                let bestZ = -Infinity;
                for (const z of zombies) {
                    if (z.dead || z.dying > 0 || b.hit.has(z)) continue;
                    const dz2 = z.z - b.mesh.position.z;
                    if (dz2 < 0.5 || dz2 > 25) continue;
                    if (Math.abs(z.x - b.mesh.position.x) > 6) continue;
                    if (dz2 > bestZ) { bestZ = dz2; best = z; }
                }
                if (best) {
                    const to = new THREE.Vector3(best.x - b.mesh.position.x, 0, best.z - b.mesh.position.z).normalize();
                    const cur = b.v.clone().normalize();
                    const t = Math.min(1, (b.magnet * dt) / Math.max(0.001, cur.angleTo(to)));
                    const steer = cur.lerp(to, t).normalize().multiplyScalar(b.v.length());
                    b.v.copy(steer);
                    b.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), cur);
                }
            }
            b.prev.copy(b.mesh.position);
            b.mesh.position.addScaledVector(b.v, dt);
            // 低帧率下子弹本帧可走 2.75 米，模型必须覆盖这段轨迹，否则看起来像凭空截断。
            // 用缩放后的几何体沿速度方向画成短曳光；高速时自动拉长，不额外增加 drawcall。
            const tracerLen = Math.max(BULLET_GEO.parameters.depth, b.v.length() * dt * 1.15);
            b.mesh.scale.z = tracerLen / BULLET_GEO.parameters.depth;
            if (b.mesh.position.z < -80 || Math.abs(b.mesh.position.x) > 12) { removeBullet(i); continue; }
            let done = false;
            // 扫本帧经过的所有网格桶，而不是只检查终点。
            // 旧实现每帧最多走 2.75 米却只查终点 ±1 米，会直接跨过僵尸 → 看起来像子弹消失。
            const minBucket = key(Math.min(b.prev.z, b.mesh.position.z) - 1);
            const maxBucket = key(Math.max(b.prev.z, b.mesh.position.z) + 1);
            for (let bucket = maxBucket; bucket >= minBucket; bucket -= 1) {
                if (done) break;
                for (const z of grid.get(bucket) ?? []) {
                    if (z.dead || z.dying > 0 || b.hit.has(z)) continue;
                    const radius = 1.1 * z.type.scale * (z.mini ? 0.6 : 1);
                    // 用本帧轨迹在目标 z 平面上的插值点做 x/y 命中，保证高速不漏判。
                    const dz = b.mesh.position.z - b.prev.z;
                    const tHit = Math.abs(dz) > 1e-6
                        ? THREE.MathUtils.clamp((z.z - b.prev.z) / dz, 0, 1) : 0;
                    const hitX = THREE.MathUtils.lerp(b.prev.x, b.mesh.position.x, tHit);
                    const hitY = THREE.MathUtils.lerp(b.prev.y, b.mesh.position.y, tHit);
                    if (Math.abs(hitX - z.x) >= radius + snap.bulletSizeAdd * 0.5
                        || hitY >= 3.2 * z.type.scale) continue;
                    // 目标 z 必须确实落在这条本帧线段范围内（避免命中桶边缘但不经过目标的怪）。
                    if (z.z < Math.min(b.prev.z, b.mesh.position.z) - 1
                        || z.z > Math.max(b.prev.z, b.mesh.position.z) + 1) continue;
                    b.hit.add(z);
                    z.flash = 0.12;
                    const isBoss = z.type.trait === 'boss';
                    // BOSS 霸体，冲锋尸冲刺期间霸体；其余怪仅外观抖动（不再定身）
                    const isCharging = z.type.trait === 'charger' && z.dashT > 0;
                    if (!isBoss && !isCharging) z.stagger = 0.13;
                    // 击退：每只怪有内置冷却，且必须先升「震荡弹头」才有效果。
                    // 旧实现每发都推（16 发/秒 × 0.38 = 每秒 6 个身位），怪永远靠不过来。
                    if (snap.knockbackMul > 0 && z.kbCd <= 0 && !isCharging) {
                        z.kbCd = BALANCE.knockbackCooldown;
                        const resist = isBoss ? 1 - BALANCE.bossKnockbackResist : 1;
                        z.z -= snap.knockbackMul * (b.crit ? 1.5 : 1) * resist;
                    }
                    sparks(b.mesh.position.x, 1.8, b.mesh.position.z, b.crit);
                    // 弹片风暴：主弹命中时溅射致命弹片（弹片自身不再连锁）
                    if (b.shrapnel && !b.isShrapnel) {
                        fireShrapnel(b.mesh.position.x, 1.6, b.mesh.position.z, b.shrapnel, b.dmg);
                    }
                    const p = project(z.x, 3, z.z);
                    // 护盾：前 N 发被挡，不掉血
                    if (z.shield > 0) {
                        z.shield -= 1;
                        onFloatText?.(p, z.shield > 0 ? '格挡' : '破盾！', '#d6ecff', 22);
                        onSfx?.('shield');
                    } else {
                        // 装甲：正面减伤
                        const dmg = z.type.trait === 'armored' ? Math.max(1, Math.ceil(b.dmg * z.type.mechanic)) : b.dmg;
                        z.hp -= dmg;
                        if (z.type.trait === 'boss') runtime.dispatch({ type: 'boss-hit', payload: { damage: dmg } });
                        onFloatText?.(p, b.crit ? `暴击 ${dmg}` : `${dmg}`, b.crit ? '#ff7a3a' : '#ffe36e', b.crit ? 30 : 22);
                        onSfx?.(b.crit ? 'crit' : 'hit');
                    }
                    shake = Math.max(shake, b.crit ? 0.42 : 0.18);
                    if (z.hp <= 0 && z.shield <= 0) killZombie(z, b.crit, snap.wave, snap.enemyHpMul);
                    if (b.left > 0) { b.left -= 1; continue; }
                    removeBullet(i); done = true; break;
                }
            }
        }

        // 技能箱：旋转悬浮 + 子弹命中拾取
        for (let i = pickups.length - 1; i >= 0; i -= 1) {
            const pk = pickups[i]!;
            pk.t += dt;
            pk.mesh.rotation.y += dt * 2;
            pk.mesh.children[0]!.position.y = 1 + Math.sin(pk.t * 3) * 0.15;
            pk.mesh.children[1]!.position.y = 1 + Math.sin(pk.t * 3) * 0.15;
            let taken = false;
            for (let bi = bullets.length - 1; bi >= 0 && !taken; bi -= 1) {
                const b = bullets[bi]!;
                if (b.frag || b.isShrapnel) continue;
                if (Math.abs(b.mesh.position.x - pk.x) < 1.2 && Math.abs(b.mesh.position.z - pk.z) < 1.2) {
                    const result = runtime.dispatch({ type: 'pickup-skill', payload: { id: pk.skill } });
                    const sp = project(pk.x, 2.5, pk.z);
                    onFloatText?.(sp, result.ok ? result.msg : '技能失效', pk.skill === 'rampage' ? '#ff7a3a' : '#d6ecff', 30);
                    onFlash?.(0.15);
                    onSfx?.('level');
                    taken = true;
                }
            }
            if (taken) {
                scene.remove(pk.mesh);
                pickups.splice(i, 1);
            }
        }

        // 狂暴特效：枪塔发红光
        const towerMesh = gunHead.children[0] as THREE.Mesh | undefined;
        const towerMat = towerMesh?.material as THREE.MeshPhongMaterial | undefined;
        if (towerMat) towerMat.color.set(snap.rampage ? '#b03020' : C.olive);

        shake = Math.max(0, shake - dt * 3.2);
        setCamera(camera, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        if (zombies.length > 64 && zombies.filter((z) => z.dead).length > zombies.length / 2) {
            zombies = zombies.filter((z) => !z.dead);
        }
        flushZombies();
    }

    return {
        update,
        setAimFromScreen,
        setFiring: (value: boolean) => { firing = value; },
        project,
        spawnAllTypes: () => {
            let i = 0;
            for (const type of ENEMY_TYPES) {
                const z = makeZombie(type, (i - 4) * 1.4, 20 - i * 4);
                if (z) zombies.push(z);
                i += 1;
            }
        },
        /** 验收钩子：生成一只冲锋尸并立刻触发冲刺（不等距离） */
        forceDash: () => {
            const type = ENEMY_TYPES.find((e) => e.id === 'charger');
            if (!type) return false;
            const z = makeZombie(type, 0, 5);
            if (!z) return false;
            z.dashed = true;
            z.dashT = BALANCE.chargerDashTime;
            zombies.push(z);
            return true;
        },
        triggerToxic: () => {
            runtime.dispatch({ type: 'toxic', payload: { seconds: BALANCE.toxicDuration } });
            addToxicPool(0, 10, BALANCE.toxicDuration);
        },
        forceSpit: () => {
            const boss = zombies.find((z) => !z.dead && z.type.trait === 'boss');
            if (!boss) return false;
            boss.spitT = BALANCE.bossSpitInterval;
            fireSpit(new THREE.Vector3(boss.x, 2.6 * boss.type.scale, boss.z + 0.8));
            return true;
        },
        nuke: () => {
            for (const z of zombies) {
                if (!z.dead) { z.dead = true; burst(z); }
            }
            onFlash?.(0.65);
            shake = 1.2;
            onSfx?.('boss');
            flushZombies();
        },
        stats: () => {
            const enemies: Record<string, number> = {};
            let frontZ: number | null = null;
            for (const z of zombies) {
                if (z.dead) continue;
                enemies[z.type.id] = (enemies[z.type.id] ?? 0) + 1;
                if (z.type.trait !== 'bomber' && (frontZ === null || z.z > frontZ)) frontZ = z.z;
            }
            const boss = zombies.find((z) => !z.dead && z.type.trait === 'boss');
            return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles,
                zombies: zombies.filter((z) => !z.dead).length, bullets: bullets.length, enemies,
                frontZ: frontZ === null ? null : +frontZ.toFixed(1),
                elites: zombies.filter((z) => !z.dead && z.affix !== null).length,
                spits: spits.length,
                spitPos: spits[0] ? { x: +spits[0].mesh.position.x.toFixed(1), y: +spits[0].mesh.position.y.toFixed(1), z: +spits[0].mesh.position.z.toFixed(1), t: +spits[0].t.toFixed(2) } : null,
                frozen: frozenNow,
                boss: boss ? { z: +boss.z.toFixed(1), hp: boss.hp, enraged: boss.enraged,
                    stagger: +boss.stagger.toFixed(2), spitT: +boss.spitT.toFixed(1) } : null,
                aim: { x: +aimPoint.x.toFixed(2), z: +aimPoint.z.toFixed(2) } };
        },
        dispose: () => {
            for (const b of bullets) scene.remove(b.mesh);
            for (const p of toxicPools) scene.remove(p.mesh);
            for (const pk of pickups) scene.remove(pk.mesh);
            for (const sp of spits) scene.remove(sp.mesh);
            bullets.length = 0; toxicPools.length = 0; pickups.length = 0; spits.length = 0;
            zombies = []; liveCount = 0;
        },
    };
}

/** 弱透视长焦 + 震屏偏移 */
function setCamera(camera: THREE.PerspectiveCamera, sx: number, sy: number): void {
    camera.fov = 17;
    camera.updateProjectionMatrix();
    camera.position.set(sx, 28 + sy, 122);
    camera.lookAt(sx * 0.3, sy * 0.3, 4);
    camera.updateMatrixWorld();
}

/** 点到线段的最短距离（酸弹拦截用：高速物体一帧走很远，不能只比两点距离） */
function distancePointToSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
    const denom = abx * abx + aby * aby + abz * abz;
    const t = denom > 1e-8 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / denom)) : 0;
    const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
