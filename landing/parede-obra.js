/*
 * A etapa em blocos: cada bloco é 1% da alvenaria. 40 assentados (serviço feito), 32 em hachura
 * vermelha (custo que já foi além do serviço) e 28 só riscados (o que falta).
 */
import * as THREE from "./vendor/three.min.js";
import { BLOCK, COLOR, blockGeometry, box, grain, hatch, material, seeded } from "./maquete.js";

export const DONE = 40;
export const SPENT = 72;
const COLUMNS = 10;
const ROWS = 10;

// Fiada par encostada à esquerda, ímpar deslocada meio bloco: a amarração de uma parede em obra.
function place(index) {
  const row = Math.floor(index / COLUMNS);
  const column = index % COLUMNS;
  return [column * BLOCK.w + (row % 2 ? 0.5 : 0) + 0.5, BLOCK.h * (row + 0.5), 0];
}

function instances(count, mat, from) {
  const mesh = new THREE.InstancedMesh(blockGeometry(), mat, count);
  mesh.castShadow = mesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const random = seeded(19 + from);
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    dummy.position.set(...place(from + i));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    const shade = 0.93 + random() * 0.07;
    mesh.setColorAt(i, color.setRGB(shade, shade, shade));
  }
  return mesh;
}

export function buildWall() {
  const group = new THREE.Group();
  const done = instances(DONE, material(COLOR.concrete, { map: grain(3), bumpMap: grain(5), bumpScale: 1.5 }), 0);
  const ahead = instances(SPENT - DONE, material(COLOR.white, { map: hatch() }), DONE);

  // os 28 riscos vão num desenho só
  const outline = new THREE.EdgesGeometry(new THREE.BoxGeometry(BLOCK.w - 0.07, BLOCK.h - 0.07, BLOCK.d));
  const edges = outline.getAttribute("position").array;
  const points = [];
  for (let i = SPENT; i < COLUMNS * ROWS; i++) {
    const at = place(i);
    edges.forEach((value, k) => points.push(value + at[k % 3]));
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  const left = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: "#828ba5" }));

  const base = box(11.1, 0.2, 1.5, material(COLOR.slab, { map: grain(9) }), 5.25, -0.1, 0);
  group.add(base, done, ahead, left);

  const dummy = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  // Cada bloco cai meio metro e assenta; antes da vez, fica fora de vista (escala zero).
  function drop(mesh, from, t, start, span) {
    for (let i = 0; i < mesh.count; i++) {
      const local = Math.min(1, Math.max(0, (t - start - (i / mesh.count) * span) / 0.32));
      const eased = 1 - (1 - local) ** 4;
      const [x, y, z] = place(from + i);
      dummy.position.set(x, y + (1 - eased) * 0.9, z);
      dummy.scale.setScalar(local === 0 ? 0 : 0.96 + 0.04 * eased);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, matrix.copy(dummy.matrix));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  const END = 2.6;
  /** Desenha o instante `t`, em segundos, da montagem. */
  function seek(t) {
    drop(done, 0, t, 0.1, 0.9);
    drop(ahead, DONE, t, 1.3, 0.75);
  }
  return {
    group,
    seek,
    finish: () => seek(END),
    duration: END,
    view: { box: [[-0.3, -0.2, -0.75], [10.8, 5.05, 0.75]], azimuth: 24, elevation: 20 },
  };
}
