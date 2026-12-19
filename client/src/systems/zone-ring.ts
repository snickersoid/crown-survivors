import * as pc from 'playcanvas';

const SEGMENTS = 96;
const WALL_HEIGHT = 6;

type HeightFn = (x: number, z: number) => number;

/**
 * Граница зоны в мире (как в battle-royale): непрерывная светящаяся стена-цилиндр
 * по кругу + яркая линия на земле. Стена полупрозрачная, «туман/барьер» за которым
 * опасно. Геометрия следует рельефу и перестраивается при сжатии зоны.
 */
export class ZoneRing {
  private heightAt: HeightFn;
  private currentRadius = -1;
  private wallMesh: pc.Mesh;
  private lineMesh: pc.Mesh;
  private wallPos: Float32Array;
  private linePos: Float32Array;

  constructor(app: pc.Application, heightAt: HeightFn) {
    this.heightAt = heightAt;
    const dev = app.graphicsDevice;

    // ── Стена (открытый цилиндр без крышек) ──
    const wVerts = (SEGMENTS + 1) * 2;
    this.wallPos = new Float32Array(wVerts * 3);
    const wIdx: number[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const b = i * 2;
      wIdx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
    this.wallMesh = new pc.Mesh(dev);
    this.wallMesh.setPositions(this.wallPos);
    this.wallMesh.setIndices(wIdx);
    this.wallMesh.update();

    const wallMat = new pc.StandardMaterial();
    wallMat.diffuse = new pc.Color(0, 0, 0);
    wallMat.emissive = new pc.Color(1, 0.72, 0.2);
    wallMat.useLighting = false;
    wallMat.blendType = pc.BLEND_ADDITIVE;
    wallMat.opacity = 0.28;
    wallMat.depthWrite = false;
    wallMat.cull = pc.CULLFACE_NONE;
    wallMat.update();
    const wallEnt = new pc.Entity('zone-wall');
    wallEnt.addComponent('render', { meshInstances: [new pc.MeshInstance(this.wallMesh, wallMat)], castShadows: false });
    app.root.addChild(wallEnt);

    // ── Яркая линия на земле (тонкое кольцо) ──
    this.linePos = new Float32Array(wVerts * 3);
    const lIdx: number[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
      const b = i * 2;
      lIdx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
    this.lineMesh = new pc.Mesh(dev);
    this.lineMesh.setPositions(this.linePos);
    this.lineMesh.setIndices(lIdx);
    this.lineMesh.update();

    const lineMat = new pc.StandardMaterial();
    lineMat.diffuse = new pc.Color(0, 0, 0);
    lineMat.emissive = new pc.Color(1, 0.85, 0.35);
    lineMat.useLighting = false;
    lineMat.blendType = pc.BLEND_ADDITIVE;
    lineMat.opacity = 0.9;
    lineMat.depthWrite = false;
    lineMat.cull = pc.CULLFACE_NONE;
    lineMat.update();
    const lineEnt = new pc.Entity('zone-line');
    lineEnt.addComponent('render', { meshInstances: [new pc.MeshInstance(this.lineMesh, lineMat)], castShadows: false });
    app.root.addChild(lineEnt);
  }

  /** Перестроить кольцо/стену под новый радиус (следует рельефу). */
  setRadius(radius: number): void {
    if (Math.abs(radius - this.currentRadius) < 0.25) return;
    this.currentRadius = radius;

    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      // стена
      const wx = cx * radius;
      const wz = cz * radius;
      const wy = this.heightAt(wx, wz);
      const wb = i * 6;
      this.wallPos[wb] = wx; this.wallPos[wb + 1] = wy; this.wallPos[wb + 2] = wz;
      this.wallPos[wb + 3] = wx; this.wallPos[wb + 4] = wy + WALL_HEIGHT; this.wallPos[wb + 5] = wz;
      // линия на земле (кольцо шириной ~0.6)
      const ix = cx * (radius - 0.3), iz = cz * (radius - 0.3);
      const ox = cx * (radius + 0.3), oz = cz * (radius + 0.3);
      const lb = i * 6;
      this.linePos[lb] = ix; this.linePos[lb + 1] = this.heightAt(ix, iz) + 0.16; this.linePos[lb + 2] = iz;
      this.linePos[lb + 3] = ox; this.linePos[lb + 4] = this.heightAt(ox, oz) + 0.16; this.linePos[lb + 5] = oz;
    }
    this.wallMesh.setPositions(this.wallPos);
    this.wallMesh.update();
    this.lineMesh.setPositions(this.linePos);
    this.lineMesh.update();
  }
}
