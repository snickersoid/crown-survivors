import * as pc from 'playcanvas';
import { makeNormalTexture } from '../assets/proc-textures';

/**
 * Небольшой пруд: глянцевый полупрозрачный диск с процедурной нормал-рябью,
 * которая медленно «плывёт» — читается как вода с бликами и лёгким волнением.
 */
export class Water {
  private mat: pc.StandardMaterial;
  private off = 0;

  constructor(app: pc.Application, x: number, y: number, z: number, radius: number) {
    const entity = new pc.Entity('water');
    entity.addComponent('render', { type: 'cylinder', castShadows: false });
    entity.setLocalScale(radius * 2, 0.04, radius * 2);
    entity.setPosition(x, y, z);

    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.12, 0.32, 0.46);
    mat.opacity = 0.74;
    mat.blendType = pc.BLEND_NORMAL;
    mat.depthWrite = false;
    mat.useMetalness = true;
    mat.metalness = 0.55;
    mat.gloss = 0.9;
    const ripple = makeNormalTexture(app, { cells: 5, octaves: 3, strength: 1.1 });
    if (ripple) {
      mat.normalMap = ripple;
      mat.normalMapTiling = new pc.Vec2(4, 4);
      mat.bumpiness = 0.5;
    }
    mat.update();
    this.mat = mat;

    const r = entity.render;
    if (r?.meshInstances) for (const mi of r.meshInstances) mi.material = mat;
    app.root.addChild(entity);
  }

  update(dt: number): void {
    this.off += dt * 0.03;
    this.mat.normalMapOffset = new pc.Vec2(this.off, this.off * 0.6);
    this.mat.update();
  }
}
