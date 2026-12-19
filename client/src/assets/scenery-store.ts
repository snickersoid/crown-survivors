import * as pc from 'playcanvas';

/**
 * glb-модели для декораций.
 * - `nat_*` — KayKit Forest Nature Pack (купленный, стиль совпадает с персонажами),
 *   лежат в assets/kaykit/nature. Основные деревья/камни/кусты/трава.
 * - остальные — Kenney Nature Kit (CC0) из assets/scenery, оставлены как акценты
 *   (цветы/грибы/пни/брёвна).
 */
export type SceneryKey =
  // KayKit Forest Nature (основной лес)
  | 'nat_tree1' | 'nat_tree2' | 'nat_tree3' | 'nat_tree5' | 'nat_tree6' | 'nat_tree7'
  | 'nat_bare1' | 'nat_bare2'
  | 'nat_rock1' | 'nat_rock3' | 'nat_rock5' | 'nat_rock6'
  | 'nat_bush1' | 'nat_bush2' | 'nat_bush3' | 'nat_bush4'
  | 'nat_grass1' | 'nat_grass2'
  // KayKit Medieval Builder (здания/башни-ориентиры)
  | 'bld_castle' | 'bld_tower' | 'bld_barracks' | 'bld_house' | 'bld_well'
  | 'bld_wall' | 'bld_market' | 'bld_mill' | 'bld_archery' | 'bld_lumber'
  // Kenney (акценты)
  | 'flower_purpleA' | 'flower_redA' | 'flower_yellowA'
  | 'flower_purpleB' | 'flower_redB'
  | 'mushroom_red' | 'mushroom_redGroup' | 'mushroom_tan' | 'mushroom_tanGroup'
  | 'stump_old' | 'stump_oldTall' | 'stump_round' | 'stump_squareDetailed'
  | 'log_large' | 'log_stack' | 'log_stackLarge';

export const SCENERY_KEYS: SceneryKey[] = [
  'nat_tree1', 'nat_tree2', 'nat_tree3', 'nat_tree5', 'nat_tree6', 'nat_tree7',
  'nat_bare1', 'nat_bare2',
  'nat_rock1', 'nat_rock3', 'nat_rock5', 'nat_rock6',
  'nat_bush1', 'nat_bush2', 'nat_bush3', 'nat_bush4',
  'nat_grass1', 'nat_grass2',
  'bld_castle', 'bld_tower', 'bld_barracks', 'bld_house', 'bld_well',
  'bld_wall', 'bld_market', 'bld_mill', 'bld_archery', 'bld_lumber',
  'flower_purpleA', 'flower_redA', 'flower_yellowA',
  'flower_purpleB', 'flower_redB',
  'mushroom_red', 'mushroom_redGroup', 'mushroom_tan', 'mushroom_tanGroup',
  'stump_old', 'stump_oldTall', 'stump_round', 'stump_squareDetailed',
  'log_large', 'log_stack', 'log_stackLarge',
];

/** Пути: KayKit-лес и здания — в своих папках; Kenney-акценты — в assets/scenery. */
function urlFor(key: SceneryKey): string {
  if (key.startsWith('nat_')) return `assets/kaykit/nature/${key}.glb`;
  if (key.startsWith('bld_')) return `assets/kaykit/buildings/${key}.glb`;
  return `assets/scenery/${key}.glb`;
}

interface ContainerResource {
  instantiateRenderEntity?: () => pc.Entity;
  scene?: pc.Entity;
}

export class SceneryStore {
  private app: pc.Application;
  private assets = new Map<SceneryKey, pc.Asset>();
  private loaded = false;

  constructor(app: pc.Application) {
    this.app = app;
  }

  /**
   * Параллельно подгружает все glb. Если какие-то не доехали — не валим всю сцену,
   * просто will warn в консоль. Сценография всё равно встанет (просто меньше моделей).
   */
  async load(): Promise<void> {
    if (this.loaded) return;
    const promises: Promise<void>[] = [];

    for (const key of SCENERY_KEYS) {
      const asset = new pc.Asset(key, 'container', { url: urlFor(key) });
      this.assets.set(key, asset);
      this.app.assets.add(asset);

      promises.push(
        new Promise<void>((resolve) => {
          asset.once('load', () => resolve());
          asset.once('error', (err: unknown) => {
            console.warn(`[SceneryStore] failed to load ${key}:`, err);
            resolve();
          });
          this.app.assets.load(asset);
        }),
      );
    }

    await Promise.all(promises);
    this.loaded = true;
  }

  has(key: SceneryKey): boolean {
    const a = this.assets.get(key);
    return !!a && !!a.resource;
  }

  /**
   * Свежий entity из glb. Возвращает null если ассет не загружен.
   * Тени включены автоматически (castShadows true, receiveShadows false для устранения акне).
   */
  instantiate(key: SceneryKey): pc.Entity | null {
    const asset = this.assets.get(key);
    if (!asset || !asset.resource) return null;
    const res = asset.resource as ContainerResource;

    let entity: pc.Entity | null = null;
    if (typeof res.instantiateRenderEntity === 'function') {
      entity = res.instantiateRenderEntity();
    } else if (res.scene) {
      entity = res.scene.clone();
    }
    if (!entity) return null;

    this.applyShadowSettings(entity);
    return entity;
  }

  private applyShadowSettings(root: pc.Entity): void {
    const visit = (e: pc.Entity): void => {
      const render = e.render;
      if (render) {
        render.castShadows = true;
        render.receiveShadows = false;
      }
      const children = e.children;
      if (children) {
        for (const c of children) if (c instanceof pc.Entity) visit(c);
      }
    };
    visit(root);
  }
}
