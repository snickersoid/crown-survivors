import * as pc from 'playcanvas';

/**
 * Дрон 03.10 (стейдж): оружейная «как на фото» — каменная комната с деревянным каркасом, дощатым
 * полом, факелом на левой стене и проёмом с лестницей справа. Собрана из плоскостей/боксов,
 * текстуры (камень/балка/доски) сняты с фото-референса. Всё без освещения (свет «запечён» в
 * оттенках), единственная анимация — мерцание факела: дёшево для слабых телефонов.
 * Начало координат — пол под героем; камера превью смотрит вдоль −Z.
 */

const ROOM_ZB = -4.5;         // задняя стена
const ZF = 10;                // передний край (за камерой)
const H = 6.6;                // высота потолка (герой ≈ 3.6)

export type RoomSlot = readonly [number, number, number, number];
export interface PhotoRoom { root: pc.Entity; slots: RoomSlot[] }

/**
 * aspect — ширина/высота холста: полуширина комнаты подбирается так, чтобы задняя стена занимала
 * ~80% ширины экрана и боковые стены были видны и на узком телефоне, и на планшете.
 */
export function buildPhotoRoom(app: pc.AppBase, layerId: number, aspect: number): PhotoRoom {
  const ROOM_W = Math.max(1.9, Math.min(5, 13.7 * 0.364 * aspect * 0.82));
  const root = new pc.Entity('preview-room');
  const texs: pc.Texture[] = [];
  const loadTex = (name: string, apply: (t: pc.Texture) => void): void => {
    app.assets.loadFromUrl(`assets/armory/${name}.jpg`, 'texture', (err, asset) => {
      const t = asset?.resource as pc.Texture | undefined;
      if (err || !t) return;
      t.addressU = pc.ADDRESS_MIRRORED_REPEAT; t.addressV = pc.ADDRESS_MIRRORED_REPEAT;
      apply(t);
    });
  };
  // Материал без освещения: текстура × оттенок.
  const pending: Record<string, pc.StandardMaterial[]> = { stone: [], beam: [], floor: [] };
  const mat = (tex: 'stone' | 'beam' | 'floor' | null, tint: [number, number, number], tu = 1, tv = 1, rot = 0): pc.StandardMaterial => {
    const m = new pc.StandardMaterial();
    m.useLighting = false;
    m.diffuse = new pc.Color(0, 0, 0);
    m.emissive = new pc.Color(tint[0], tint[1], tint[2]);
    m.emissiveMapTiling = new pc.Vec2(tu, tv);
    m.emissiveMapRotation = rot;
    m.cull = pc.CULLFACE_NONE;
    m.update();
    if (tex) pending[tex]!.push(m);
    return m;
  };
  const put = (type: 'plane' | 'box' | 'cylinder', m: pc.Material, pos: [number, number, number], scale: [number, number, number], euler: [number, number, number] = [0, 0, 0]): pc.Entity => {
    const e = new pc.Entity();
    e.addComponent('render', { type, material: m, layers: [layerId], castShadows: false, receiveShadows: false });
    root.addChild(e);
    e.setLocalPosition(pos[0], pos[1], pos[2]);
    e.setLocalScale(scale[0], scale[1], scale[2]);
    e.setLocalEulerAngles(euler[0], euler[1], euler[2]);
    return e;
  };
  const SX = 3.9, SY = 2.9;    // размер одного повтора камня
  /** Стена лицом к камере (плоскость XY). */
  const wallZ = (x0: number, x1: number, y0: number, y1: number, z: number, tint: [number, number, number]): void => {
    put('plane', mat('stone', tint, (x1 - x0) / SX, (y1 - y0) / SY), [(x0 + x1) / 2, (y0 + y1) / 2, z], [x1 - x0, 1, y1 - y0], [90, 0, 0]);
  };
  /** Боковая стена (плоскость YZ). */
  const wallX = (x: number, z0: number, z1: number, y0: number, y1: number, tint: [number, number, number]): void => {
    put('plane', mat('stone', tint, (y1 - y0) / SY, (z1 - z0) / SX), [x, (y0 + y1) / 2, (z0 + z1) / 2], [y1 - y0, 1, z1 - z0], [0, 0, 90]);
  };
  const beamV = mat('beam', [0.95, 0.9, 0.85]);
  const beamH = mat('beam', [0.85, 0.8, 0.75], 1, 1, 90);
  const beam = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, horiz: boolean): void => {
    put('box', horiz ? beamH : beamV, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0]);
  };

  const W = ROOM_W, ZB = ROOM_ZB;
  const DX0 = W - 1.15, DX1 = W - 0.2, DH = 4.1;      // дверной проём в задней стене
  const BACK: [number, number, number] = [1.0, 0.97, 0.94];
  const SIDE_L: [number, number, number] = [1.15, 1.0, 0.85];   // левая — теплее (факел)
  const SIDE_R: [number, number, number] = [0.8, 0.78, 0.78];

  // Пол и потолок
  put('plane', mat('floor', [1, 1, 1], (2 * W) / 2.7, (ZF - ZB) / 2.7), [0, 0, (ZF + ZB) / 2], [2 * W, 1, ZF - ZB]);
  put('plane', mat('floor', [0.28, 0.25, 0.23], (2 * W) / 2.7, (ZF - ZB) / 2.7), [0, H, (ZF + ZB) / 2], [2 * W, 1, ZF - ZB]);
  // Задняя стена с проёмом
  wallZ(-W, DX0, 0, H, ZB, BACK);
  wallZ(DX0, DX1, DH, H, ZB, BACK);
  wallZ(DX1, W, 0, H, ZB, BACK);
  // Боковые стены
  wallX(-W, ZB, ZF, 0, H, SIDE_L);
  wallX(W, ZB, ZF, 0, H, SIDE_R);

  // Каркас задней стены: стойки, косяки, перемычка, пояс, плинтус, верхняя обвязка
  const T = 0.16;                               // вынос балок от стены
  beam(-W, -W + 0.3, 0, H, ZB, ZB + T, false);
  beam(DX0 - 0.3, DX0, 0, H, ZB, ZB + T, false);
  beam(DX1, W, 0, H, ZB, ZB + T, false);
  beam(DX0 - 0.3, W, DH, DH + 0.3, ZB, ZB + T + 0.02, true);
  beam(-W + 0.3, DX0 - 0.3, 2.2, 2.5, ZB, ZB + T, true);
  beam(-W + 0.3, DX0 - 0.3, 0, 0.35, ZB, ZB + T, true);
  beam(-W, W, H - 0.35, H, ZB, ZB + T + 0.04, true);
  // Каркас боковых стен: стойки через 3, пояс и плинтус отрезками между ними; потолочные балки
  for (let z = ZB + 3; z < ZF; z += 3) {
    for (const s of [-1, 1]) {
      const xa = s < 0 ? -W : W - T, xb = s < 0 ? -W + T : W;
      beam(xa, xb, 0, H, z - 0.15, z + 0.15, false);
      beam(xa, xb, 2.2, 2.5, z - 2.85, z - 0.15, true);
      beam(xa, xb, 0, 0.35, z - 2.85, z - 0.15, true);
    }
    beam(-W, W, H - 0.3, H, z - 0.15, z + 0.15, true);
  }

  // Лестница за проёмом: ступени уходят вверх и вглубь, сверху льётся холодный свет
  const STEP_N = 9, RISE = 0.5, RUN = 0.55;
  for (let i = 0; i < STEP_N; i++) {
    const k = 0.08 + 0.04 * i;                  // чем выше, тем светлее
    const z1 = ZB - 0.5 - i * RUN;
    put('box', mat(null, [0.8 * k, 0.9 * k, 1.1 * k]), [(DX0 + DX1) / 2, (i + 0.5) * RISE, z1 - RUN / 2], [DX1 - DX0, RISE, RUN]);
  }
  const ZS = ZB - 0.5 - STEP_N * RUN;
  wallX(DX0, ZS, ZB, 0, H, [0.3, 0.33, 0.4]);
  wallX(DX1, ZS, ZB, 0, H, [0.6, 0.68, 0.85]);
  put('plane', mat('floor', [0.3, 0.27, 0.25], 0.4, 0.2), [(DX0 + DX1) / 2, 0.01, ZB - 0.25], [DX1 - DX0, 1, 0.5]);
  wallZ(DX0, DX1, 0, H, ZS, [1.3, 1.5, 1.9]);

  // Мягкие текстуры-градиенты (канвас): свечение и тень под героем
  const radial = (stops: Array<[number, string]>): pc.Texture => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new pc.Texture(app.graphicsDevice, { width: 64, height: 64, format: pc.PIXELFORMAT_RGBA8, mipmaps: false });
    t.setSource(c);
    texs.push(t);
    return t;
  };
  const glowTex = radial([[0, 'rgb(255,190,90)'], [0.35, 'rgb(150,70,18)'], [0.7, 'rgb(40,16,3)'], [1, 'rgb(0,0,0)']]);
  const fireTex = radial([[0, 'rgb(255,250,200)'], [0.3, 'rgb(255,170,50)'], [0.65, 'rgb(170,50,5)'], [1, 'rgb(0,0,0)']]);
  const shadeTex = radial([[0, 'rgba(0,0,0,0.75)'], [0.6, 'rgba(0,0,0,0.35)'], [1, 'rgba(0,0,0,0)']]);
  const add = (t: pc.Texture, k: number): pc.StandardMaterial => {
    const m = mat(null, [k, k, k]);
    m.emissiveMap = t;
    m.blendType = pc.BLEND_ADDITIVE;
    m.depthWrite = false;
    m.update();
    return m;
  };
  const shade = mat(null, [0, 0, 0]);
  shade.opacityMap = shadeTex; shade.opacityMapChannel = 'a';
  shade.blendType = pc.BLEND_NORMAL; shade.depthWrite = false; shade.update();
  put('plane', shade, [0, 0.03, 0], [3.4, 1, 2.6]);

  // Факел на левой стене: кронштейн, древко, чаша, пламя + отсвет на стене
  const TZ = -2.5, TY = 3.7, TX = -W + 0.42;
  const iron = mat(null, [0.07, 0.06, 0.055]);
  put('box', iron, [-W + 0.17, TY, TZ], [0.34, 0.07, 0.07]);
  put('cylinder', mat('beam', [0.6, 0.5, 0.42]), [TX - 0.06, TY + 0.28, TZ], [0.09, 0.95, 0.09], [0, 0, -14]);
  put('cylinder', iron, [TX + 0.05, TY + 0.74, TZ], [0.2, 0.16, 0.2], [0, 0, -14]);
  const wallGlowM = add(glowTex, 0.85), haloM = add(glowTex, 0.5), fireM = add(fireTex, 1.6);
  put('plane', wallGlowM, [-W + 0.02, TY + 0.9, TZ], [5.2, 1, 6.0], [0, 0, 90]);
  put('plane', add(glowTex, 0.22), [-0.6, 0.04, TZ + 0.6], [3.6, 1, 5.0]);            // тёплое пятно на полу
  const halo = put('plane', haloM, [TX + 0.1, TY + 1.1, TZ + 0.02], [1.9, 1, 1.9], [90, 0, 0]);
  const fire = put('plane', fireM, [TX + 0.1, TY + 1.12, TZ + 0.04], [0.42, 1, 0.8], [90, 0, 0]);

  let t = 0;
  const tick = (dt: number): void => {
    t += dt;
    const f = 0.5 + 0.2 * Math.sin(t * 11.3) + 0.17 * Math.sin(t * 23.7 + 1.3) + 0.13 * Math.sin(t * 5.1 + 0.7);   // 0..1
    fire.setLocalScale(0.38 + 0.1 * f, 1, 0.72 + 0.22 * f);
    fire.setLocalPosition(TX + 0.1 + 0.03 * Math.sin(t * 7.9), TY + 1.08 + 0.1 * f, TZ + 0.04);
    halo.setLocalScale(1.7 + 0.4 * f, 1, 1.7 + 0.4 * f);
    const g = 0.7 + 0.3 * f;
    wallGlowM.emissive.set(g, g, g); wallGlowM.update();
  };
  app.on('update', tick);
  root.once('destroy', () => {
    app.off('update', tick);
    for (const x of texs) x.destroy();
  });

  for (const name of ['stone', 'beam', 'floor'] as const) {
    loadTex(name, (tx) => { for (const m of pending[name]!) { m.emissiveMap = tx; m.update(); } });
  }
  // Места для купленных обликов на стенах: x, y (ступни над полом), z, поворот.
  const zw = ZB + 0.3, xs = W - 0.3, dc = (DX0 + DX1) / 2;
  const slots: RoomSlot[] = [
    [-W * 0.62, 4.6, zw, 0], [dc, 4.6, zw, 0], [(dc - W * 0.62) / 2, 4.6, zw, 0],
    [xs, 2.5, -2.0, -55], [-xs, 2.5, -1.6, 55], [xs, 0.4, -2.0, -55], [-xs, 0.4, -1.6, 55], [xs, 4.6, -2.0, -55],
  ];
  if (W >= 2.6) slots.push([-W + 1.3, 2.5, zw, 0], [-W + 1.3, 0.4, zw, 0], [xs, 2.5, 0.2, -55], [-xs, 2.5, 0.4, 55]);
  return { root, slots };
}
