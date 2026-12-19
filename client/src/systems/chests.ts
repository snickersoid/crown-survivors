import * as pc from 'playcanvas';
import type { ModelStore } from '../assets/models';
import { t } from '../i18n';

export type BoostType = 'damage' | 'rapid' | 'speed' | 'heal' | 'magnet';

export interface BoostInfo {
  type: BoostType;
  icon: string;
  label: string;
  /** длительность действия, сек (0 = мгновенный, напр. лечение). */
  duration: number;
}

export const BOOSTS: Record<BoostType, BoostInfo> = {
  damage: { type: 'damage', icon: '⚔️', label: t('ch.damage'), duration: 15 },
  rapid:  { type: 'rapid',  icon: '⚡', label: t('ch.rapid'), duration: 12 },
  speed:  { type: 'speed',  icon: '👟', label: t('ch.speed'), duration: 12 },
  heal:   { type: 'heal',   icon: '❤️', label: t('ch.heal'), duration: 0 },
  magnet: { type: 'magnet', icon: '🧲', label: t('ch.magnet'), duration: 15 },
};

const BOOST_KEYS: BoostType[] = ['damage', 'rapid', 'speed', 'heal', 'magnet'];

/** Цвет свечения/индикации по типу буста — им красим диск, свет и парящий шар. */
function boostColor(b: BoostType): pc.Color {
  switch (b) {
    case 'heal':   return new pc.Color(1.0, 0.32, 0.4);
    case 'magnet': return new pc.Color(0.42, 0.78, 1.0);
    case 'speed':  return new pc.Color(0.5, 1.0, 0.6);
    case 'rapid':  return new pc.Color(1.0, 0.92, 0.42);
    default:       return new pc.Color(1.0, 0.55, 0.22); // damage
  }
}

interface Chest {
  root: pc.Entity;
  lid: pc.Entity;
  disc: pc.Entity;       // круглое свечение на земле
  orb: pc.Entity;        // парящий шар-индикатор содержимого
  light: pc.LightComponent | null;
  boost: BoostType;
  born: number;
  active: boolean;
  respawnAt: number;
  x: number;
  z: number;
}

/**
 * Сундуки с РАСХОДУЕМЫМИ бустами. Стилизованная модель из примитивов (бочкообразная
 * крышка, деревянный корпус, золотая окантовка + замок), круглое свечение на земле,
 * цветной точечный свет и парящий шар — всё в цвет буста. Логика буста — в game.ts.
 */
export class Chests {
  private app: pc.Application;
  private heightAt: (x: number, z: number) => number;
  private zoneRadius: () => number;
  private chests: Chest[] = [];
  private now = 0;
  private woodMat: pc.StandardMaterial;
  private goldMat: pc.StandardMaterial;
  private readonly respawnDelay = 12;
  private seed = 1337;
  private models: ModelStore | null;

  onPickup?: (boost: BoostType, pos: pc.Vec3) => void;

  constructor(
    app: pc.Application,
    heightAt: (x: number, z: number) => number,
    zoneRadius: () => number,
    count = 6,
    models: ModelStore | null = null,
  ) {
    this.app = app;
    this.heightAt = heightAt;
    this.zoneRadius = zoneRadius;
    this.models = models;

    this.woodMat = new pc.StandardMaterial();
    this.woodMat.diffuse = new pc.Color(0.4, 0.26, 0.13);
    this.woodMat.gloss = 0.15;
    this.woodMat.useMetalness = false;
    this.woodMat.emissive = new pc.Color(0.06, 0.04, 0.02);
    this.woodMat.update();

    this.goldMat = new pc.StandardMaterial();
    this.goldMat.diffuse = new pc.Color(0.95, 0.76, 0.28);
    this.goldMat.gloss = 0.6;
    this.goldMat.metalness = 0.7;
    this.goldMat.useMetalness = true;
    this.goldMat.emissive = new pc.Color(0.28, 0.2, 0.05);
    this.goldMat.update();

    for (let i = 0; i < count; i++) this.chests.push(this.makeChest(i));
  }

  private rnd(): number {
    this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff;
    return this.seed / 0x7fffffff;
  }

  private addBox(parent: pc.Entity, name: string, sx: number, sy: number, sz: number, px: number, py: number, pz: number, mat: pc.StandardMaterial): pc.Entity {
    const e = new pc.Entity(name);
    e.addComponent('render', { type: 'box', castShadows: true });
    e.setLocalScale(sx, sy, sz);
    e.setLocalPosition(px, py, pz);
    const r = e.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;
    parent.addChild(e);
    return e;
  }

  private makeChest(i: number): Chest {
    const root = new pc.Entity(`chest-${i}`);

    // Реальная модель сундука (KayKit chest_gold) — или процедурная (fallback).
    const inst = this.models?.instantiate('chest-gold') ?? null;
    let lid: pc.Entity;
    if (inst) {
      const m = inst.entity;
      m.setLocalScale(0.85, 0.85, 0.85);
      m.setLocalPosition(0, 0, 0);
      m.findComponents('render').forEach((c) => { (c as pc.RenderComponent).castShadows = true; });
      root.addChild(m);
      lid = m;
    } else {
      this.addBox(root, 'chest-body', 0.9, 0.52, 0.62, 0, 0.26, 0, this.woodMat);
      this.addBox(root, 'chest-band', 0.94, 0.09, 0.66, 0, 0.12, 0, this.goldMat);
      this.addBox(root, 'chest-edgeL', 0.06, 0.52, 0.66, -0.46, 0.26, 0, this.goldMat);
      this.addBox(root, 'chest-edgeR', 0.06, 0.52, 0.66, 0.46, 0.26, 0, this.goldMat);
      lid = new pc.Entity('chest-lid');
      lid.addComponent('render', { type: 'cylinder', castShadows: true });
      lid.setLocalScale(0.6, 0.9, 0.6);
      lid.setLocalEulerAngles(0, 0, 90);
      lid.setLocalPosition(0, 0.54, 0);
      const lr = lid.render;
      if (lr?.meshInstances) for (const mi of lr.meshInstances) mi.material = this.woodMat;
      root.addChild(lid);
      this.addBox(lid, 'lid-hoop1', 1.02, 0.12, 0.12, 0, 0, 0.34, this.goldMat);
      this.addBox(lid, 'lid-hoop2', 1.02, 0.12, 0.12, 0, 0, -0.34, this.goldMat);
      this.addBox(root, 'chest-lock', 0.14, 0.18, 0.06, 0, 0.42, 0.33, this.goldMat);
    }

    // Круглое свечение на земле (диск) — цвет по бусту
    const disc = new pc.Entity('chest-disc');
    disc.addComponent('render', { type: 'cylinder', castShadows: false });
    disc.setLocalScale(2.3, 0.02, 2.3);
    disc.setLocalPosition(0, 0.03, 0);
    const dm = new pc.StandardMaterial();
    dm.diffuse = new pc.Color(0, 0, 0);
    dm.emissive = new pc.Color(1, 0.85, 0.35);
    dm.useLighting = false;
    dm.blendType = pc.BLEND_ADDITIVE;
    dm.opacity = 0.5;
    dm.depthWrite = false;
    dm.update();
    const dr = disc.render;
    if (dr?.meshInstances) for (const mi of dr.meshInstances) mi.material = dm;
    root.addChild(disc);

    // Парящий шар-индикатор содержимого
    const orb = new pc.Entity('chest-orb');
    orb.addComponent('render', { type: 'sphere', castShadows: false });
    orb.setLocalScale(0.26, 0.26, 0.26);
    orb.setLocalPosition(0, 1.15, 0);
    const om = new pc.StandardMaterial();
    om.diffuse = new pc.Color(0, 0, 0);
    om.emissive = new pc.Color(1, 0.85, 0.35);
    om.useLighting = false;
    om.update();
    const or = orb.render;
    if (or?.meshInstances) for (const mi of or.meshInstances) mi.material = om;
    root.addChild(orb);

    // Цветной точечный свет
    const lightE = new pc.Entity('chest-light');
    lightE.addComponent('light', { type: 'point', color: new pc.Color(1, 0.85, 0.35), intensity: 1.4, range: 4.5, castShadows: false });
    lightE.setLocalPosition(0, 0.9, 0);
    root.addChild(lightE);

    this.app.root.addChild(root);

    const chest: Chest = {
      root, lid, disc, orb, light: lightE.light ?? null,
      boost: BOOST_KEYS[i % BOOST_KEYS.length]!,
      born: 0, active: true, respawnAt: 0, x: 0, z: 0,
    };
    this.placeChest(chest);
    return chest;
  }

  private setChestColor(c: Chest): void {
    const col = boostColor(c.boost);
    const dr = c.disc.render;
    if (dr?.meshInstances?.[0]) {
      const m = dr.meshInstances[0].material as pc.StandardMaterial;
      m.emissive = col.clone();
      m.update();
    }
    const or = c.orb.render;
    if (or?.meshInstances?.[0]) {
      const m = or.meshInstances[0].material as pc.StandardMaterial;
      m.emissive = col.clone();
      m.update();
    }
    if (c.light) c.light.color = col.clone();
  }

  private placeChest(c: Chest): void {
    const r = this.zoneRadius() * (0.25 + this.rnd() * 0.6);
    const a = this.rnd() * Math.PI * 2;
    c.x = Math.cos(a) * r;
    c.z = Math.sin(a) * r;
    c.boost = BOOST_KEYS[Math.floor(this.rnd() * BOOST_KEYS.length)]!;
    this.setChestColor(c);
    c.root.setPosition(c.x, this.heightAt(c.x, c.z), c.z);
    c.root.enabled = true;
    c.active = true;
    c.born = this.now;
  }

  update(dt: number, heroPos: pc.Vec3): void {
    this.now += dt;
    for (const c of this.chests) {
      if (!c.active) {
        if (this.now >= c.respawnAt) this.placeChest(c);
        continue;
      }
      // Парение + вращение корпуса.
      const bob = Math.sin(this.now * 2 + c.x) * 0.12;
      c.root.setPosition(c.x, this.heightAt(c.x, c.z) + 0.22 + bob, c.z);
      c.root.setLocalEulerAngles(0, this.now * 35, 0);
      // Пульс диска + свет + вращение/подпрыгивание шара.
      const pulse = 0.5 + 0.5 * Math.sin(this.now * 4 + c.x);
      const dr = c.disc.render;
      if (dr?.meshInstances?.[0]) {
        const m = dr.meshInstances[0].material as pc.StandardMaterial;
        m.opacity = 0.4 + 0.28 * pulse;
        m.update();
      }
      if (c.light) c.light.intensity = 1.1 + 0.7 * pulse;
      c.orb.setLocalPosition(0, 1.12 + Math.sin(this.now * 3 + c.z) * 0.08, 0);

      const dx = c.x - heroPos.x;
      const dz = c.z - heroPos.z;
      if (dx * dx + dz * dz < 1.7 * 1.7) {
        c.active = false;
        c.root.enabled = false;
        c.respawnAt = this.now + this.respawnDelay;
        this.onPickup?.(c.boost, new pc.Vec3(c.x, this.heightAt(c.x, c.z), c.z));
      }
    }
  }

  /** Позиции активных сундуков (для миникарты). */
  positions(): { x: number; z: number }[] {
    return this.chests.filter((c) => c.active).map((c) => ({ x: c.x, z: c.z }));
  }

  reset(): void {
    this.now = 0;
    this.seed = 1337;
    for (const c of this.chests) this.placeChest(c);
  }
}
