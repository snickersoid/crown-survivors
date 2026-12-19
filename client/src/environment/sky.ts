import * as pc from 'playcanvas';

/**
 * Градиентный купол неба: большая сфера, видимая изнутри (cull front), с
 * вершинной раскраской от насыщенного зенита к светлому горизонту. Unlit и без
 * тумана — читается как настоящее небо за миром.
 *
 * Поддерживает переключение день/ночь (setNight): днём emissive белый и купол
 * читается как есть, ночью — тёмно-синий тинт + светящаяся луна.
 */
export class Sky {
  private material: pc.StandardMaterial;
  private moon: pc.Entity;

  constructor(app: pc.Application) {
    const R = 320;
    const lat = 18;
    const lon = 28;
    const top = new pc.Color(0.25, 0.5, 0.85);
    const horizon = new pc.Color(0.78, 0.86, 0.95);

    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= lat; i++) {
      const theta = (i / lat) * Math.PI;
      const y = Math.cos(theta);
      const rr = Math.sin(theta);
      for (let j = 0; j <= lon; j++) {
        const phi = (j / lon) * Math.PI * 2;
        positions.push(rr * Math.cos(phi) * R, y * R, rr * Math.sin(phi) * R);
        const t = Math.pow(Math.max(0, y * 0.5 + 0.5), 0.7);
        colors.push(
          horizon.r + (top.r - horizon.r) * t,
          horizon.g + (top.g - horizon.g) * t,
          horizon.b + (top.b - horizon.b) * t,
          1,
        );
      }
    }
    const cols = lon + 1;
    for (let i = 0; i < lat; i++) {
      for (let j = 0; j < lon; j++) {
        const a = i * cols + j;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setColors(colors);
    mesh.setIndices(indices);
    mesh.update();

    const material = new pc.StandardMaterial();
    material.useLighting = false;
    material.emissive = new pc.Color(1, 1, 1);
    material.emissiveVertexColor = true;
    material.cull = pc.CULLFACE_FRONT; // видим изнутри
    material.useFog = false;
    material.depthWrite = false;
    material.update();
    this.material = material;

    const mi = new pc.MeshInstance(mesh, material);
    mi.castShadow = false;
    const entity = new pc.Entity('sky');
    entity.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    app.root.addChild(entity);

    // Луна — светящийся диск в куполе, виден только в ночном режиме.
    const moonMat = new pc.StandardMaterial();
    moonMat.useLighting = false;
    moonMat.emissive = new pc.Color(0.95, 0.97, 1);
    moonMat.emissiveIntensity = 2;
    moonMat.useFog = false;
    moonMat.depthWrite = false;
    moonMat.update();
    const moon = new pc.Entity('moon');
    moon.addComponent('render', { type: 'sphere', castShadows: false, receiveShadows: false });
    const mr = moon.render;
    if (mr) mr.meshInstances.forEach((m) => { m.material = moonMat; m.castShadow = false; });
    moon.setLocalScale(22, 22, 22);
    // Высоко над горизонтом, чуть сбоку.
    moon.setLocalPosition(-140, 150, -220);
    moon.enabled = false;
    app.root.addChild(moon);
    this.moon = moon;
  }

  /** Переключить купол в ночной (лунный) вид или обратно в дневной. */
  setNight(on: boolean): void {
    // Тёмно-синий тинт emissive гасит и синит весь купол без пересборки меша.
    this.material.emissive = on ? new pc.Color(0.16, 0.2, 0.42) : new pc.Color(1, 1, 1);
    this.material.update();
    this.moon.enabled = on;
  }
}
