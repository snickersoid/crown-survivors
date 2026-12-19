// «Конструктор героя» — СТЕЙДЖ-инструмент владельца (задача Олега 2026-09-24).
// Полностью самодостаточный PlayCanvas-оверлей на СВОЁМ холсте: НЕ трогает движок
// игры и НЕ влияет на другие квесты (открывается ТОЛЬКО по карточке «Конструктор»
// на стейдже).
//
// ЖЕСТОВАЯ ВЕРСИЯ (задача Олега 2026-09-24, «делаю всё пальцами»):
//   1. Щипок двумя пальцами — приблизить/отдалить героя (зум камеры). Колесо мыши тоже.
//   2. В конструкторе участвуют ТОЛЬКО ригнутые модели (у которых есть скелет-кости,
//      их части тела можно двигать). Стоковые/статичные модели убраны.
//   3. Добавлен Дракон (boss-dragon, 98 костей) наравне со Стражем Леса и Ходоком.
//   4. Любую КОСТЬ (часть тела) или ПРЕДМЕТ берём «зажатием 1 сек», затем водим пальцем —
//      и она двигается за пальцем (перемещение в плоскости экрана).
//   5. Взятый ПРЕДМЕТ: короткое повторное касание — переключить в режим «крутить», тогда
//      движение пальца вращает предмет. Если отпустить предмет рядом с частью тела — он
//      прикрепляется к этой кости и ОСТАЁТСЯ там после «Сохранить».
//   6. Все модели стоят НА ПОЛУ (грунтимся по AABB, ступни на y=0 — не проваливаются).
//   7. Никаких ползунков-«шкал поворота»: всё делается жестами пальцев на экране.

import * as pc from 'playcanvas';
import { ModelStore, type ModelKey } from './assets/models';

const IS_STAGE = ((import.meta as unknown as { env?: { VITE_MP_PATH?: string } }).env?.VITE_MP_PATH) === '/mps/';

// ───────────────────────── субъекты редактирования ─────────────────────────
// ТОЛЬКО ригнутые модели (со скелетом-скином): их кости можно двигать. Все стоковые/
// статичные меши убраны (задача Олега 2026-09-24). Список кандидатов — фильтруем по
// наличию файла И наличию скелета (has skin) при открытии.
interface Subject { id: string; name: string; icon: string; model: ModelKey; scale: number; }
const SUBJECT_CANDIDATES: Subject[] = [
  { id: 'forest-warden-anim', name: 'Страж Леса', icon: '🌲', model: 'forest-warden-anim', scale: 1.0 },
  { id: 'walker', name: 'Ходок', icon: '🗡️', model: 'walker', scale: 1.0 },
  { id: 'dragon', name: 'Дракон', icon: '🐉', model: 'boss-dragon', scale: 2.2 },
];
let SUBJECTS: Subject[] = [];

// ───────────────────────── предметы (оружие) ─────────────────────────
// Предметы, которые можно добавить в сцену, взять, покрутить и вставить в кость.
const ITEM_CANDIDATES: { key: ModelKey; name: string }[] = [
  { key: 'sword', name: 'Меч' }, { key: 'sword2h', name: 'Двуруч' },
  { key: 'axe', name: 'Топор' }, { key: 'axe2h', name: 'Секира' },
  { key: 'bow', name: 'Лук' }, { key: 'crossbow', name: 'Арбалет' },
  { key: 'dagger', name: 'Кинжал' }, { key: 'staff', name: 'Посох' },
  { key: 'staff2', name: 'Жезл' }, { key: 'wand', name: 'Волшебная палочка' },
  { key: 'shield', name: 'Щит' }, { key: 'spellbook', name: 'Книга' },
];

// ───────────────────────── персист сборки ─────────────────────────
interface SavedItem { key: ModelKey; bone: string | null; p: [number, number, number]; r: [number, number, number]; s: number; }
interface BuildData { bones: Record<string, { p: [number, number, number]; r: [number, number, number] }>; items: SavedItem[]; }
function buildKey(id: string): string { return `surv:herobuild:${id}`; }
function loadBuild(id: string): BuildData {
  try { const v = JSON.parse(localStorage.getItem(buildKey(id)) || '{}'); return { bones: v.bones ?? {}, items: Array.isArray(v.items) ? v.items : [] }; }
  catch { return { bones: {}, items: [] }; }
}
function saveBuildData(id: string, data: BuildData): void {
  try { localStorage.setItem(buildKey(id), JSON.stringify(data)); } catch { /* */ }
}

// ───────────────────────── ручки (что можно схватить) ─────────────────────────
type Handle =
  | { kind: 'bone'; node: pc.GraphNode; name: string; marker: pc.Entity }
  | { kind: 'item'; node: pc.Entity; key: ModelKey; marker: pc.Entity };

// ───────────────────────── глобальное состояние ─────────────────────────
let overlay: HTMLDivElement | null = null;
let app: pc.Application | null = null;
let models: ModelStore | null = null;
let onResize: (() => void) | null = null;
let gamePaused: { autoRender: boolean; timeScale: number } | null = null;

let view: 'pick' | 'edit' = 'pick';
let curId = '';

let camEntity: pc.Entity | null = null;
let heroRoot: pc.Entity | null = null;   // держит модель, смещается для грунта
let heroModel: pc.Entity | null = null;
let itemsRoot: pc.Entity | null = null;  // отвязанные предметы (мировые координаты)
let markersRoot: pc.Entity | null = null;
let anim: { play: (n: string | null) => void; update: (dt: number) => void; setSpeed: (s: number) => void } | null = null;

let handles: Handle[] = [];
let boneByName: Record<string, pc.GraphNode> = {};
let modifiedBones = new Set<string>();
let selected: Handle | null = null;
let itemMode: 'move' | 'rotate' = 'move';

// Грунт/центровка.
let needCenter = 0;         // счётчик кадров активной центровки после ребилда
let modelHeight = 2.2;
let markerSize = 0.08;
const pendingGroundItems: pc.Entity[] = [];

// Материалы маркеров (создаются один раз на app).
let matBone: pc.StandardMaterial | null = null;
let matBoneSel: pc.StandardMaterial | null = null;
let matItem: pc.StandardMaterial | null = null;
let matItemSel: pc.StandardMaterial | null = null;

// Камера-орбита.
let orbitYaw = 0.4, orbitPitch = 0.2, orbitR = 7, orbitTargetY = 1.1;
const MIN_R = 1.5, MAX_R = 30;

// Жесты.
const LONGPRESS_MS = 450;    // «зажатие», но короче — держать 1с неподвижно на телефоне не выходило (Олег 2026-09-24)
const TAP_MOVE = 14;         // px — порог «это тап/долгое нажатие», не перетаскивание
type Ptr = { x: number; y: number };
const pointers = new Map<number, Ptr>();
let primaryId = -1;
let downX = 0, downY = 0, downTime = 0, lastX = 0, lastY = 0;
let lpTimer: number | null = null;
let pendingHandle: Handle | null = null;
let gesture: 'none' | 'orbit' | 'pinch' | 'manip' = 'none';
let pinchStartDist = 0, pinchStartR = 7;

const _tmpV = new pc.Vec3();

function subjectOf(id: string): Subject { return SUBJECTS.find((s) => s.id === id) ?? SUBJECTS[0]!; }
export function constructorEnabled(): boolean { return IS_STAGE && ['446223925'].includes(String((window as any).Telegram?.WebApp?.initDataUnsafe?.user?.id || '')); }   // ЗБТ: только разработчикам

// ───────────────────────── открытие/закрытие ─────────────────────────
export function openConstructor(): void {
  if (!IS_STAGE) return;
  if (overlay) { overlay.style.display = 'flex'; return; }
  injectStyle();
  overlay = document.createElement('div');
  overlay.id = 'hc-ov';
  overlay.innerHTML = `
    <canvas id="hc-canvas"></canvas>
    <div class="hc-top">
      <div class="hc-title">🛠 Конструктор героя</div>
      <button id="hc-close" class="hc-x" type="button">✖</button>
    </div>

    <div id="hc-pick" class="hc-pick">
      <div class="hc-pick-hd">Выбери ригнутую модель</div>
      <div id="hc-heroes" class="hc-heroes"></div>
      <div class="hc-pick-bottom">
        <div id="hc-pick-name" class="hc-pick-name"></div>
        <button id="hc-enter" class="hc-btn hc-play" type="button">РЕДАКТИРОВАТЬ →</button>
      </div>
    </div>

    <div id="hc-edit" class="hc-edit" style="display:none;">
      <div class="hc-edit-hd">
        <button id="hc-back" class="hc-mini" type="button">← Назад</button>
        <span id="hc-edit-name" class="hc-edit-name"></span>
      </div>
      <div id="hc-sec" class="hc-sec">
        <div id="hc-status" class="hc-status">Тяни пальцем прямо за часть тела/предмет — двигается. По пустому — поворот камеры.</div>
        <div class="hc-palette-hd">➕ Добавить предмет:</div>
        <div id="hc-palette" class="hc-palette"></div>
        <div class="hc-actions">
          <button id="hc-mode" class="hc-btn hc-modebtn" type="button" style="display:none;">🔁 Крутить</button>
          <button id="hc-del" class="hc-btn hc-delbtn" type="button" style="display:none;">🗑 Удалить</button>
        </div>
        <div class="hc-actions">
          <button id="hc-deselect" class="hc-btn" type="button">✖ Снять выбор</button>
          <button id="hc-reset" class="hc-btn" type="button">↩︎ Сброс</button>
          <button id="hc-save" class="hc-btn hc-savep" type="button">💾 Сохранить</button>
        </div>
      </div>
      <div id="hc-hint" class="hc-hint">тяни за часть тела — двигать · по пустому — осмотреть · щипок — зум</div>
    </div>`;
  document.body.appendChild(overlay);

  overlay.querySelector('#hc-close')?.addEventListener('pointerdown', (e) => { e.preventDefault(); closeConstructor(); });
  bindControls();

  pauseGame();
  const canvas = overlay.querySelector('#hc-canvas') as HTMLCanvasElement;
  initScene(canvas);
}

export function closeConstructor(): void {
  resumeGame();
  if (onResize) { window.removeEventListener('resize', onResize); onResize = null; }
  detachPointerListeners();
  if (app) { try { app.destroy(); } catch { /* */ } app = null; }
  models = null; camEntity = heroRoot = heroModel = itemsRoot = markersRoot = null; anim = null;
  handles = []; boneByName = {}; modifiedBones = new Set(); selected = null;
  matBone = matBoneSel = matItem = matItemSel = null;
  pointers.clear(); pendingGroundItems.length = 0;
  if (lpTimer !== null) { clearTimeout(lpTimer); lpTimer = null; }
  if (overlay) { overlay.remove(); overlay = null; }
}

function pauseGame(): void {
  if (gamePaused) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).game?.app;
    if (g) { gamePaused = { autoRender: g.autoRender, timeScale: g.timeScale }; g.autoRender = false; g.timeScale = 0; }
  } catch { /* */ }
}
function resumeGame(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const g = (window as any).game?.app;
    if (g && gamePaused) { g.autoRender = gamePaused.autoRender; g.timeScale = gamePaused.timeScale; }
  } catch { /* */ }
  gamePaused = null;
}

// ───────────────────────── экраны ─────────────────────────
function updateView(): void {
  const pick = overlay?.querySelector('#hc-pick') as HTMLElement | null;
  const edit = overlay?.querySelector('#hc-edit') as HTMLElement | null;
  if (pick) pick.style.display = view === 'pick' ? '' : 'none';
  if (edit) edit.style.display = view === 'edit' ? '' : 'none';
  if (view === 'edit') {
    const nm = overlay?.querySelector('#hc-edit-name') as HTMLElement | null;
    if (nm) nm.textContent = `${subjectOf(curId).icon} ${subjectOf(curId).name}`;
  } else {
    const nm = overlay?.querySelector('#hc-pick-name') as HTMLElement | null;
    if (nm) nm.textContent = SUBJECTS.length ? `${subjectOf(curId).icon} ${subjectOf(curId).name}` : '';
  }
  updateStatus();
}

function buildHeroTabs(): void {
  const box = overlay?.querySelector('#hc-heroes') as HTMLElement | null;
  if (!box) return;
  box.innerHTML = '';
  if (!SUBJECTS.length) { box.innerHTML = '<div class="hc-nojoint">Ригнутых моделей не найдено.</div>'; return; }
  for (const s of SUBJECTS) {
    const b = document.createElement('button');
    b.className = 'hc-hero' + (s.id === curId ? ' on' : '');
    b.type = 'button';
    b.textContent = `${s.icon} ${s.name}`;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (s.id === curId) return;
      curId = s.id;
      box.querySelectorAll('.hc-hero').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      rebuildHero();
      updateView();
    });
    box.appendChild(b);
  }
}

function buildPalette(): void {
  const box = overlay?.querySelector('#hc-palette') as HTMLElement | null;
  if (!box || !models) return;
  box.innerHTML = '';
  const avail = ITEM_CANDIDATES.filter((it) => models!.has(it.key));
  if (!avail.length) { box.innerHTML = '<div class="hc-nojoint">Нет доступных предметов.</div>'; return; }
  for (const it of avail) {
    const b = document.createElement('button');
    b.className = 'hc-palbtn'; b.type = 'button'; b.textContent = it.name;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); spawnItem(it.key); });
    box.appendChild(b);
  }
}

function bindControls(): void {
  overlay?.querySelector('#hc-enter')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (!SUBJECTS.length) return; view = 'edit'; updateView();
  });
  overlay?.querySelector('#hc-back')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); view = 'pick'; selected = null; updateView();
  });
  overlay?.querySelector('#hc-mode')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (selected?.kind === 'item') { itemMode = itemMode === 'move' ? 'rotate' : 'move'; updateStatus(); }
  });
  overlay?.querySelector('#hc-del')?.addEventListener('pointerdown', (e) => { e.preventDefault(); deleteSelectedItem(); });
  overlay?.querySelector('#hc-deselect')?.addEventListener('pointerdown', (e) => { e.preventDefault(); setSelected(null); });
  overlay?.querySelector('#hc-reset')?.addEventListener('pointerdown', (e) => {
    e.preventDefault(); saveBuildData(curId, { bones: {}, items: [] }); rebuildHero(); toast('Сброшено');
  });
  overlay?.querySelector('#hc-save')?.addEventListener('pointerdown', (e) => { e.preventDefault(); doSave(); });
}

function setLabel(sel: string, txt: string): void {
  const el = overlay?.querySelector(sel) as HTMLElement | null; if (el) el.textContent = txt;
}
function toast(msg: string): void {
  const el = overlay?.querySelector('#hc-hint') as HTMLElement | null;
  if (!el) return;
  el.textContent = msg; el.classList.add('flash');
  window.setTimeout(() => el.classList.remove('flash'), 1100);
}

function updateStatus(): void {
  const mode = overlay?.querySelector('#hc-mode') as HTMLElement | null;
  const del = overlay?.querySelector('#hc-del') as HTMLElement | null;
  const isItem = selected?.kind === 'item';
  if (mode) { mode.style.display = isItem ? '' : 'none'; mode.textContent = itemMode === 'move' ? '🔁 Крутить' : '✋ Двигать'; }
  if (del) del.style.display = isItem ? '' : 'none';
  let txt: string;
  if (!selected) txt = 'Тяни пальцем прямо за часть тела/предмет — двигается. По пустому — поворот камеры.';
  else if (selected.kind === 'bone') txt = `Выбрано: ${selected.name} — веди пальцем, двигается.`;
  else txt = `Предмет выбран · режим: ${itemMode === 'move' ? 'ДВИГАТЬ' : 'КРУТИТЬ'} (тап по предмету — сменить). Отпусти у кости — прилипнет.`;
  setLabel('#hc-status', txt);
}

// ───────────────────────── сцена ─────────────────────────
async function initScene(canvas: HTMLCanvasElement): Promise<void> {
  app = new pc.Application(canvas, {
    mouse: new pc.Mouse(canvas),
    touch: new pc.TouchDevice(canvas),
    graphicsDeviceOptions: { antialias: true, alpha: false, powerPreference: 'high-performance' },
  });
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  models = new ModelStore(app);
  onResize = () => app?.resizeCanvas();
  window.addEventListener('resize', onResize);

  app.scene.ambientLight = new pc.Color(0.42, 0.46, 0.54);

  const sun = new pc.Entity('hc-sun');
  sun.addComponent('light', { type: 'directional', color: new pc.Color(1, 0.96, 0.9), intensity: 1.7, castShadows: true, shadowBias: 0.06, normalOffsetBias: 0.06, shadowDistance: 40 });
  sun.setEulerAngles(38, 24, 0);
  app.root.addChild(sun);

  const cam = new pc.Entity('hc-cam');
  cam.addComponent('camera', { clearColor: new pc.Color(0.09, 0.12, 0.2), fov: 42, nearClip: 0.1, farClip: 200 });
  app.root.addChild(cam);
  camEntity = cam;

  const ground = new pc.Entity('hc-ground');
  ground.addComponent('render', { type: 'plane', castShadows: false });
  ground.setLocalScale(60, 1, 60);
  const gm = new pc.StandardMaterial();
  gm.diffuse = new pc.Color(0.16, 0.2, 0.26); gm.gloss = 0.1; gm.useMetalness = false; gm.update();
  ground.render!.meshInstances.forEach((mi) => { mi.material = gm; });
  app.root.addChild(ground);

  itemsRoot = new pc.Entity('hc-items'); app.root.addChild(itemsRoot);
  markersRoot = new pc.Entity('hc-markers'); app.root.addChild(markersRoot);

  matBone = mkMat(0.2, 0.85, 1); matBoneSel = mkMat(1, 0.85, 0.2);
  matItem = mkMat(1, 0.35, 0.9); matItemSel = mkMat(1, 1, 1);

  attachPointerListeners(canvas);

  await models.load();
  if (!app || !models) return;

  // Фильтруем кандидатов: только загруженные И ригнутые (есть скелет-скин).
  SUBJECTS = SUBJECT_CANDIDATES.filter((s) => models!.has(s.model) && hasSkin(s.model));
  if (!SUBJECTS.length) SUBJECTS = SUBJECT_CANDIDATES.filter((s) => models!.has(s.model));
  curId = SUBJECTS[0]?.id ?? '';
  view = 'pick';

  buildHeroTabs();
  buildPalette();
  rebuildHero();
  updateView();

  applyCam();
  app.on('update', (dt: number) => stepScene(dt));
  app.start();
}

function mkMat(r: number, g: number, b: number): pc.StandardMaterial {
  const m = new pc.StandardMaterial();
  m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(r, g, b); m.useLighting = false; m.update();
  return m;
}

/** Есть ли у модели скелет-скин (кости для деформации) — иначе она «статичная». */
function hasSkin(key: ModelKey): boolean {
  if (!models) return false;
  const inst = models.instantiate(key);
  if (!inst) return false;
  let skinned = false;
  inst.entity.findComponents('render').forEach((c) => {
    for (const mi of (c as pc.RenderComponent).meshInstances ?? []) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if ((mi as any).skinInstance) skinned = true;
    }
  });
  try { inst.entity.destroy(); } catch { /* */ }
  return skinned;
}

/** Собрать кости деформации из скин-инстансов всех мешей. */
function collectBones(root: pc.Entity): pc.GraphNode[] {
  const set = new Set<pc.GraphNode>();
  root.findComponents('render').forEach((c) => {
    for (const mi of (c as pc.RenderComponent).meshInstances ?? []) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const si = (mi as any).skinInstance;
      if (si && Array.isArray(si.bones)) for (const b of si.bones) if (b) set.add(b);
    }
  });
  return [...set];
}

function rebuildHero(): void {
  const rootApp = app, ms = models, mRoot = markersRoot, iRoot = itemsRoot;
  if (!rootApp || !ms || !mRoot || !iRoot) return;
  // очистить прежнее
  if (heroRoot) { try { heroRoot.destroy(); } catch { /* */ } heroRoot = null; }
  for (const c of [...mRoot.children]) { try { (c as pc.Entity).destroy(); } catch { /* */ } }
  for (const c of [...iRoot.children]) { try { (c as pc.Entity).destroy(); } catch { /* */ } }
  handles = []; boneByName = {}; modifiedBones = new Set(); selected = null; heroModel = null; anim = null;

  const s = subjectOf(curId);
  if (!s) return;
  const inst = ms.instantiate(s.model);
  if (!inst) return;

  const hr = new pc.Entity('hc-hero'); rootApp.root.addChild(hr);
  const hm = inst.entity; hr.addChild(hm);
  hm.setLocalScale(s.scale, s.scale, s.scale);
  hm.setLocalPosition(0, 0, 0);
  heroRoot = hr; heroModel = hm;
  anim = inst.animator;

  // Привести к покою (idle/walk), затем ЗАМОРОЗИТЬ аниматор — позу ведём вручную.
  const names = inst.animations;
  const clip = names.find((n) => /idle|survey|stand/i.test(n)) ?? names.find((n) => /walk|run|move/i.test(n)) ?? names[0] ?? null;
  if (clip && anim) { anim.play(clip); anim.update(0.3); anim.setSpeed(0); }

  // Кости → ручки + маркеры.
  const bones = collectBones(hm);
  for (const b of bones) {
    const nm = b.name ?? '';
    if (!boneByName[nm]) boneByName[nm] = b;
    const marker = mkMarker(matBone!);
    handles.push({ kind: 'bone', node: b, name: nm, marker });
  }

  // высота модели / размер маркеров — прикинем по числу костей позже в грунте
  markerSize = 0.08;
  needCenter = 10;

  // Применить сохранённую сборку.
  const data = loadBuild(curId);
  for (const [nm, t] of Object.entries(data.bones)) {
    const bone = boneByName[nm];
    if (!bone) continue;
    bone.setLocalPosition(t.p[0], t.p[1], t.p[2]);
    bone.setLocalEulerAngles(t.r[0], t.r[1], t.r[2]);
    modifiedBones.add(nm);
  }
  for (const it of data.items) spawnItem(it.key, it);
}

function mkMarker(mat: pc.StandardMaterial): pc.Entity {
  const e = new pc.Entity('hc-mk');
  e.addComponent('render', { type: 'sphere', castShadows: false });
  e.render!.meshInstances.forEach((mi) => { mi.material = mat; });
  markersRoot!.addChild(e);
  return e;
}

// ───────────────────────── предметы ─────────────────────────
function spawnItem(key: ModelKey, saved?: SavedItem): void {
  const ms = models, iRoot = itemsRoot;
  if (!app || !ms || !iRoot) return;
  const inst = ms.instantiate(key);
  if (!inst?.entity) { toast('Предмет не загружен'); return; }
  const ent = inst.entity;
  const marker = mkMarker(matItem!);
  const handle: Handle = { kind: 'item', node: ent, key, marker };

  if (saved) {
    const s = saved.s || 1;
    ent.setLocalScale(s, s, s);
    if (saved.bone && boneByName[saved.bone]) {
      boneByName[saved.bone]!.addChild(ent);
      ent.setLocalPosition(saved.p[0], saved.p[1], saved.p[2]);
      ent.setLocalEulerAngles(saved.r[0], saved.r[1], saved.r[2]);
    } else {
      iRoot.addChild(ent);
      ent.setLocalPosition(saved.p[0], saved.p[1], saved.p[2]);
      ent.setLocalEulerAngles(saved.r[0], saved.r[1], saved.r[2]);
    }
  } else {
    const sc = Math.max(1, modelHeight / 2.2);
    ent.setLocalScale(sc, sc, sc);
    iRoot.addChild(ent);
    ent.setLocalPosition(modelHeight * 0.45, 0, modelHeight * 0.2);
    pendingGroundItems.push(ent);
    handles.push(handle);
    setSelected(handle);
    toast(`Добавлен предмет — зажми 1с чтобы взять`);
    return;
  }
  handles.push(handle);
}

function deleteSelectedItem(): void {
  if (selected?.kind !== 'item') return;
  const node = selected.node, marker = selected.marker;
  handles = handles.filter((h) => h !== selected);
  try { node.destroy(); } catch { /* */ }
  try { marker.destroy(); } catch { /* */ }
  setSelected(null);
  toast('Предмет удалён');
}

function setSelected(h: Handle | null): void {
  selected = h;
  if (h?.kind === 'item') itemMode = 'move';
  updateStatus();
}

// ───────────────────────── сохранение ─────────────────────────
function doSave(): void {
  const data: BuildData = { bones: {}, items: [] };
  for (const nm of modifiedBones) {
    const b = boneByName[nm];
    if (!b) continue;
    const p = b.getLocalPosition(), r = b.getLocalEulerAngles();
    data.bones[nm] = { p: [p.x, p.y, p.z], r: [r.x, r.y, r.z] };
  }
  for (const h of handles) {
    if (h.kind !== 'item') continue;
    const ent = h.node;
    const parent = ent.parent;
    let bone: string | null = null;
    if (parent && parent !== itemsRoot && parent.name && boneByName[parent.name] === parent) bone = parent.name;
    const p = ent.getLocalPosition(), r = ent.getLocalEulerAngles(), sc = ent.getLocalScale();
    data.items.push({ key: h.key, bone, p: [p.x, p.y, p.z], r: [r.x, r.y, r.z], s: sc.x });
  }
  saveBuildData(curId, data);
  toast('💾 Сохранено — предметы останутся на местах');
}

// ───────────────────────── камера ─────────────────────────
function applyCam(): void {
  const camE = camEntity;
  if (!camE) return;
  const cy = Math.cos(orbitYaw), sy = Math.sin(orbitYaw);
  const cp = Math.cos(orbitPitch), sp = Math.sin(orbitPitch);
  camE.setPosition(sy * orbitR * cp, orbitTargetY + sp * orbitR, cy * orbitR * cp);
  camE.lookAt(0, orbitTargetY, 0);
}

// ───────────────────────── жесты ─────────────────────────
let pdHandler: ((e: PointerEvent) => void) | null = null;
let pmHandler: ((e: PointerEvent) => void) | null = null;
let puHandler: ((e: PointerEvent) => void) | null = null;
let wheelHandler: ((e: WheelEvent) => void) | null = null;

function attachPointerListeners(canvas: HTMLCanvasElement): void {
  canvas.style.touchAction = 'none';
  pdHandler = (e) => onPointerDown(e, canvas);
  pmHandler = (e) => onPointerMove(e, canvas);
  puHandler = (e) => onPointerUp(e);
  wheelHandler = (e) => { e.preventDefault(); orbitR = clamp(orbitR * (1 + Math.sign(e.deltaY) * 0.1), MIN_R, MAX_R); applyCam(); };
  canvas.addEventListener('pointerdown', pdHandler);
  window.addEventListener('pointermove', pmHandler);
  window.addEventListener('pointerup', puHandler);
  window.addEventListener('pointercancel', puHandler);
  canvas.addEventListener('wheel', wheelHandler, { passive: false });
}
function detachPointerListeners(): void {
  if (pmHandler) window.removeEventListener('pointermove', pmHandler);
  if (puHandler) { window.removeEventListener('pointerup', puHandler); window.removeEventListener('pointercancel', puHandler); }
  pdHandler = pmHandler = puHandler = null; wheelHandler = null;
}

function clamp(v: number, a: number, b: number): number { return Math.max(a, Math.min(b, v)); }

function pointerPos(e: PointerEvent, canvas: HTMLCanvasElement): Ptr {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function twoPtrDist(): number {
  const it = [...pointers.values()];
  if (it.length < 2) return 0;
  return Math.hypot(it[0]!.x - it[1]!.x, it[0]!.y - it[1]!.y);
}

function clearLp(): void { if (lpTimer !== null) { clearTimeout(lpTimer); lpTimer = null; } }

function onPointerDown(e: PointerEvent, canvas: HTMLCanvasElement): void {
  const p = pointerPos(e, canvas);
  pointers.set(e.pointerId, p);

  if (pointers.size >= 2) {
    clearLp();
    gesture = 'pinch'; pinchStartDist = twoPtrDist(); pinchStartR = orbitR;
    return;
  }

  primaryId = e.pointerId;
  downX = lastX = p.x; downY = lastY = p.y; downTime = performance.now();
  gesture = 'none';
  pendingHandle = view === 'edit' ? pickHandle(p.x, p.y, canvas) : null;

  clearLp();
  lpTimer = window.setTimeout(() => {
    lpTimer = null;
    if (gesture === 'none' && pointers.size === 1 && pendingHandle) {
      setSelected(pendingHandle);
      gesture = 'manip';
      toast(pendingHandle.kind === 'bone' ? `Взял: ${pendingHandle.name}` : 'Взял предмет — веди пальцем');
    }
  }, LONGPRESS_MS);
}

function onPointerMove(e: PointerEvent, canvas: HTMLCanvasElement): void {
  if (!pointers.has(e.pointerId)) return;
  const p = pointerPos(e, canvas);
  pointers.set(e.pointerId, p);

  if (gesture === 'pinch' && pointers.size >= 2) {
    const d = twoPtrDist();
    if (d > 1 && pinchStartDist > 1) { orbitR = clamp(pinchStartR * (pinchStartDist / d), MIN_R, MAX_R); applyCam(); }
    return;
  }
  if (e.pointerId !== primaryId) return;

  const dx = p.x - lastX, dy = p.y - lastY;
  lastX = p.x; lastY = p.y;
  const movedFromDown = Math.hypot(p.x - downX, p.y - downY);

  if (gesture === 'none' && movedFromDown > TAP_MOVE) {
    clearLp();
    // Задача Олега 2026-09-24: части тела «не берутся при зажатии» — держать палец
    // неподвижно 1 сек на телефоне почти невозможно (микродвижения рвут долгое нажатие).
    // ФИКС: если палец опустился ПРЯМО на кость/предмет (pendingHandle) — сразу берём его
    // и двигаем перетаскиванием (без ожидания секунды). По пустому месту — орбита камеры.
    if (selected && (itemMode === 'rotate' && selected.kind === 'item')) gesture = 'manip';
    else if (pendingHandle) {
      setSelected(pendingHandle);
      gesture = 'manip';
      toast(pendingHandle.kind === 'bone' ? `Двигаю: ${pendingHandle.name}` : 'Двигаю предмет');
    }
    else if (selected && pickHandle(downX, downY, canvas) === selected) gesture = 'manip';
    else gesture = 'orbit';
  }

  if (gesture === 'orbit') {
    orbitYaw += dx * 0.01;
    orbitPitch = clamp(orbitPitch + dy * 0.006, -0.35, 1.2);
    applyCam();
  } else if (gesture === 'manip' && selected) {
    if (selected.kind === 'item' && itemMode === 'rotate') rotateNode(selected.node, dx, dy);
    else moveNode(selected, dx, dy, canvas);
  }
}

function onPointerUp(e: PointerEvent): void {
  const wasPrimary = e.pointerId === primaryId;
  pointers.delete(e.pointerId);

  if (gesture === 'manip' && selected?.kind === 'item') tryAttach(selected);

  if (wasPrimary && gesture === 'none') {
    // короткий тап (без перетаскивания и без долгого зажатия)
    clearLp();
    const dt = performance.now() - downTime;
    const moved = Math.hypot(lastX - downX, lastY - downY);
    if (moved < TAP_MOVE && dt < LONGPRESS_MS && view === 'edit') {
      if (selected?.kind === 'item') {
        // «вторым касанием крутить» — переключаем режим предмета
        itemMode = itemMode === 'move' ? 'rotate' : 'move'; updateStatus();
        toast(itemMode === 'rotate' ? 'Режим: КРУТИТЬ' : 'Режим: ДВИГАТЬ');
      } else {
        setSelected(null);
      }
    }
  }

  if (gesture !== 'pinch') clearLp();

  if (pointers.size === 1) {
    // остался один палец после щипка — продолжаем как обычный жест
    const [id, pos] = [...pointers.entries()][0]!;
    primaryId = id; downX = lastX = pos.x; downY = lastY = pos.y; downTime = performance.now(); gesture = 'none';
  } else if (pointers.size === 0) {
    gesture = 'none'; primaryId = -1;
  }
}

// ───────────────────────── пикинг / манипуляция ─────────────────────────
function pickHandle(px: number, py: number, canvas: HTMLCanvasElement): Handle | null {
  const camE = camEntity;
  if (!camE?.camera) return null;
  const cam = camE.camera;
  const camPos = camE.getPosition();
  const fwd = camE.forward;
  const sx = canvas.width ? canvas.clientWidth / canvas.width : 1;
  const sy = canvas.height ? canvas.clientHeight / canvas.height : 1;
  const RAD_ITEM = 60, RAD_BONE = 34;
  let best: Handle | null = null, bestD = Infinity, bestItem = false;
  for (const h of handles) {
    const wp = h.node.getPosition();
    if ((wp.x - camPos.x) * fwd.x + (wp.y - camPos.y) * fwd.y + (wp.z - camPos.z) * fwd.z <= 0) continue; // за камерой
    cam.worldToScreen(wp, _tmpV);
    if (_tmpV.z < 0) continue;
    const dxp = _tmpV.x * sx - px, dyp = _tmpV.y * sy - py;
    const d = Math.hypot(dxp, dyp);
    const rad = h.kind === 'item' ? RAD_ITEM : RAD_BONE;
    if (d > rad) continue;
    // предметы приоритетнее костей при равной близости
    const isItem = h.kind === 'item';
    if ((isItem && !bestItem) || (isItem === bestItem && d < bestD)) { best = h; bestD = d; bestItem = isItem; }
  }
  return best;
}

function moveNode(h: Handle, dx: number, dy: number, canvas: HTMLCanvasElement): void {
  const camE = camEntity;
  if (!camE?.camera) return;
  const node = h.node;
  const wp = node.getPosition().clone();
  const dist = camE.getPosition().distance(wp);
  const fovRad = (camE.camera.fov * Math.PI) / 180;
  const worldPerPx = (2 * Math.tan(fovRad / 2) * dist) / Math.max(1, canvas.clientHeight);
  const right = camE.right.clone().mulScalar(dx * worldPerPx);
  const up = camE.up.clone().mulScalar(-dy * worldPerPx);
  wp.add(right).add(up);
  node.setPosition(wp);
  if (h.kind === 'bone') modifiedBones.add(h.name);
}

function rotateNode(node: pc.GraphNode, dx: number, dy: number): void {
  const camE = camEntity;
  if (!camE) return;
  const up = camE.up, right = camE.right;
  const qy = new pc.Quat().setFromAxisAngle(up, dx * 0.4);
  const qx = new pc.Quat().setFromAxisAngle(right, dy * 0.4);
  const nr = qy.mul(qx).mul(node.getRotation());
  node.setRotation(nr);
}

function reparentKeepWorld(node: pc.Entity, parent: pc.GraphNode): void {
  const wp = node.getPosition().clone();
  const wr = node.getRotation().clone();
  parent.addChild(node);
  node.setPosition(wp);
  node.setRotation(wr);
}

/** Отпустили предмет: если рядом кость — вставляем в неё (прилипает), иначе оставляем в мире. */
function tryAttach(h: Handle): void {
  const camE = camEntity, iRoot = itemsRoot;
  if (h.kind !== 'item' || !camE?.camera || !iRoot) return;
  const canvas = app?.graphicsDevice.canvas as HTMLCanvasElement | undefined;
  if (!canvas) return;
  const cam = camE.camera;
  const sx = canvas.width ? canvas.clientWidth / canvas.width : 1;
  const sy = canvas.height ? canvas.clientHeight / canvas.height : 1;
  cam.worldToScreen(h.node.getPosition(), _tmpV);
  const ix = _tmpV.x * sx, iy = _tmpV.y * sy;
  const camPos = camE.getPosition(), fwd = camE.forward;
  let bone: pc.GraphNode | null = null, bestD = 46;
  for (const b of handles) {
    if (b.kind !== 'bone') continue;
    const wp = b.node.getPosition();
    if ((wp.x - camPos.x) * fwd.x + (wp.y - camPos.y) * fwd.y + (wp.z - camPos.z) * fwd.z <= 0) continue;
    cam.worldToScreen(wp, _tmpV);
    if (_tmpV.z < 0) continue;
    const d = Math.hypot(_tmpV.x * sx - ix, _tmpV.y * sy - iy);
    if (d < bestD) { bestD = d; bone = b.node; }
  }
  if (bone) { reparentKeepWorld(h.node, bone); toast(`Прикреплено к «${bone.name}»`); }
  else if (h.node.parent !== iRoot) { reparentKeepWorld(h.node, iRoot); }
}

// ───────────────────────── тик ─────────────────────────
function stepScene(_dt: number): void {
  if (!heroModel) return;

  // Грунт: держим модель на полу (ступни y=0), не даём провалиться. Пока идёт манипуляция
  // — не перецентровываем по X/Z, только не даём провалиться.
  if (gesture !== 'manip') groundModel();

  // Догрунтить только что добавленные предметы (AABB считается лениво — на след. кадре).
  if (pendingGroundItems.length) {
    for (const it of pendingGroundItems) groundItem(it);
    pendingGroundItems.length = 0;
  }

  // Маркеры: следуют за костями/предметами.
  const camPos = camEntity?.getPosition();
  for (const h of handles) {
    const wp = h.node.getPosition();
    h.marker.setPosition(wp);
    const isSel = h === selected;
    const base = h.kind === 'item' ? (isSel ? matItemSel! : matItem!) : (isSel ? matBoneSel! : matBone!);
    h.marker.render!.meshInstances.forEach((mi) => { mi.material = base; });
    // маркеры костей крупнее у выбранной; масштаб чуть по дистанции для читаемости
    let sz = h.kind === 'item' ? markerSize * 1.6 : markerSize;
    if (isSel) sz *= 1.8;
    if (camPos) sz *= clamp(camPos.distance(wp) / 7, 0.6, 2.2);
    h.marker.setLocalScale(sz, sz, sz);
    h.marker.enabled = h.kind === 'bone' ? view === 'edit' : true;
  }
}

function aabbOf(root: pc.Entity): pc.BoundingBox | null {
  let bb: pc.BoundingBox | null = null;
  root.findComponents('render').forEach((c) => {
    for (const mi of (c as pc.RenderComponent).meshInstances ?? []) {
      if (!bb) bb = mi.aabb.clone(); else bb.add(mi.aabb);
    }
  });
  return bb;
}

function groundModel(): void {
  const hr = heroRoot, hm = heroModel;
  if (!hr || !hm) return;
  const bb = aabbOf(hm);
  if (!bb) return;
  const min = bb.getMin(), max = bb.getMax(), c = bb.center;
  const cur = hr.getLocalPosition();
  if (needCenter > 0) {
    hr.setLocalPosition(cur.x - c.x, cur.y - min.y, cur.z - c.z);
    modelHeight = Math.max(0.5, max.y - min.y);
    markerSize = clamp(modelHeight * 0.018, 0.03, 0.4);
    orbitTargetY = modelHeight * 0.5;
    orbitR = clamp(modelHeight * 2.4, MIN_R, MAX_R);
    applyCam();
    needCenter--;
  } else if (Math.abs(min.y) > 0.02) {
    hr.setLocalPosition(cur.x, cur.y - min.y, cur.z);
  }
}

function groundItem(ent: pc.Entity): void {
  const bb = aabbOf(ent);
  if (!bb) return;
  const min = bb.getMin();
  if (Math.abs(min.y) > 0.001) {
    const p = ent.getPosition();
    ent.setPosition(p.x, p.y - min.y, p.z);
  }
}

function injectStyle(): void {
  if (document.getElementById('hc-style')) return;
  const st = document.createElement('style');
  st.id = 'hc-style';
  st.textContent = `
  #hc-ov{position:fixed;inset:0;z-index:100002;display:flex;background:#0a1018;overflow:hidden;font-family:inherit;color:#fff;touch-action:none;}
  #hc-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;}
  .hc-top{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;justify-content:space-between;padding:10px 14px;z-index:2;}
  .hc-title{font-size:17px;font-weight:800;text-shadow:0 2px 6px rgba(0,0,0,.6);}
  .hc-x{background:rgba(20,28,44,.85);border:1px solid rgba(255,255,255,.18);color:#fff;font-size:16px;width:38px;height:38px;border-radius:10px;cursor:pointer;}
  .hc-pick{position:absolute;left:0;right:0;top:52px;bottom:0;display:flex;flex-direction:column;z-index:2;pointer-events:none;}
  .hc-pick-hd{text-align:center;font-size:14px;font-weight:700;opacity:.85;padding:4px 12px;}
  .hc-heroes{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding:6px 12px;pointer-events:auto;}
  .hc-hero{background:linear-gradient(180deg,rgba(46,58,92,.92),rgba(24,32,54,.92));border:1px solid rgba(255,255,255,.14);color:#fff;font-size:13px;font-weight:700;padding:7px 12px;border-radius:10px;cursor:pointer;}
  .hc-hero.on{border-color:#ffd166;box-shadow:0 0 0 1px rgba(255,209,102,.6);}
  .hc-pick-bottom{margin-top:auto;display:flex;flex-direction:column;gap:10px;align-items:center;padding:14px 16px calc(16px + env(safe-area-inset-bottom));background:linear-gradient(180deg,rgba(10,16,24,0),rgba(10,16,24,.9) 40%);pointer-events:auto;}
  .hc-pick-name{font-size:18px;font-weight:800;}
  .hc-play{background:linear-gradient(180deg,#f4b83e,#d68a12);border-color:rgba(255,220,140,.5);color:#231600;font-size:16px;font-weight:800;min-width:220px;text-align:center;}
  .hc-edit{position:absolute;left:0;right:0;top:52px;bottom:0;display:flex;flex-direction:column;z-index:2;pointer-events:none;}
  .hc-edit-hd{display:flex;align-items:center;gap:10px;padding:2px 12px;pointer-events:auto;}
  .hc-mini{background:rgba(20,28,44,.85);border:1px solid rgba(255,255,255,.18);color:#fff;font-size:13px;font-weight:700;padding:7px 12px;border-radius:10px;cursor:pointer;}
  .hc-edit-name{font-size:16px;font-weight:800;}
  .hc-sec{margin-top:auto;display:flex;flex-direction:column;gap:9px;padding:12px 16px calc(14px + env(safe-area-inset-bottom));background:linear-gradient(180deg,rgba(10,16,24,0),rgba(10,16,24,.93) 22%);pointer-events:auto;max-height:52vh;overflow-y:auto;}
  .hc-status{font-size:12px;font-weight:700;color:#ffd166;text-align:center;min-height:16px;}
  .hc-palette-hd{font-size:12px;opacity:.75;font-weight:700;}
  .hc-palette{display:flex;gap:6px;flex-wrap:wrap;}
  .hc-palbtn{background:rgba(24,32,54,.9);border:1px solid rgba(255,255,255,.14);color:#fff;font-size:12px;font-weight:700;padding:6px 10px;border-radius:9px;cursor:pointer;}
  .hc-btn{background:linear-gradient(180deg,rgba(60,72,110,.95),rgba(30,40,64,.95));border:1px solid rgba(255,255,255,.16);color:#fff;font-size:13px;font-weight:700;padding:10px 12px;border-radius:11px;cursor:pointer;}
  .hc-actions{display:flex;gap:8px;}
  .hc-actions .hc-btn{flex:1;}
  .hc-modebtn{background:linear-gradient(180deg,#3a5a86,#22384f);border-color:rgba(125,211,252,.5);}
  .hc-delbtn{background:linear-gradient(180deg,#7a2832,#4a1820);border-color:rgba(255,140,140,.4);}
  .hc-savep{background:linear-gradient(180deg,#2e7d46,#1c5230);border-color:rgba(120,255,160,.4);}
  .hc-nojoint{font-size:12px;opacity:.7;}
  .hc-hint{position:absolute;left:0;right:0;bottom:calc(2px + env(safe-area-inset-bottom));text-align:center;font-size:11px;opacity:.6;transition:opacity .2s;pointer-events:none;padding:0 10px;}
  .hc-hint.flash{opacity:1;color:#ffd166;font-weight:700;}
  `;
  document.head.appendChild(st);
}
