/*
 * As peças soltas da obra e o apartamento do topo. Os blocos são só anotados (lugar, giro, tom):
 * quem usa decide se os põe prontos (docs/landing/) ou se os assenta um a um (topo.js).
 */
import * as THREE from "./vendor/three.min.js";
import {
  BLOCK,
  COLOR,
  box,
  grain,
  material,
  rounded,
  seeded,
  tapeTexture,
} from "./maquete.js";

const random = seeded(11);

export function block(group, x, y, z, width = BLOCK.w, turn = 0) {
  const tint = new THREE.Color(COLOR.concrete).offsetHSL(
    0,
    0,
    (random() - 0.5) * 0.07,
  );
  (group.userData.bricks ??= []).push({ at: [x, y, z], width, turn, tint });
}

/**
 * Parede em amarração, do ponto (x, z) ao longo de um eixo. `heights(u)` diz quantas fiadas há
 * em cada posição, e `open(u, row)` abre vão de porta ou janela.
 */
export function wall(
  group,
  { x, z, length, axis = "x", heights, open = () => false, base = 0 },
) {
  for (let row = 0; row < 12; row++) {
    const shift = row % 2 ? 0.5 : 0;
    for (let start = -shift; start < length; start += 1) {
      const from = Math.max(start, 0);
      const to = Math.min(start + 1, length);
      const width = to - from;
      const u = from + width / 2;
      if (width < 0.4 || row >= heights(u) || open(u, row)) continue;
      const y = base + BLOCK.h * (row + 0.5);
      if (axis === "x") block(group, x + u, y, z, width);
      else block(group, x, y, z + u, width, -Math.PI / 2);
    }
  }
}

export function pallet(group, x, z, layers = 3) {
  const wood = material(COLOR.wood);
  for (const dz of [-0.55, 0, 0.55])
    group.add(box(1.9, 0.14, 0.22, wood, x, 0.07, z + dz));
  group.add(box(1.9, 0.09, 1.4, wood, x, 0.19, z));
  for (let layer = 0; layer < layers; layer++)
    for (const dx of [-0.47, 0.47])
      for (const dz of [-0.47, 0, 0.47]) {
        if (layer === layers - 1 && dx > 0 && dz > 0) continue;
        block(group, x + dx, 0.235 + BLOCK.h * (layer + 0.5), z + dz, 0.94);
      }
}

export function cementBag(group, x, y, z, turn = 0) {
  const bag = new THREE.Group();
  bag.add(rounded(1.15, 0.34, 0.72, 0.15, material("#d9cdb8"), 0, 0, 0));
  bag.add(rounded(0.3, 0.352, 0.73, 0.14, material("#1f35b5"), 0.05, 0, 0));
  bag.position.set(x, y + 0.17, z);
  bag.rotation.y = turn;
  group.add(bag);
}

export function bucket(group, x, z, fill = "#8b93a8") {
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.26, 0.6, 28, 1, false),
    material(COLOR.steel, { roughness: 0.6 }),
  );
  body.position.set(x, 0.3, z);
  body.castShadow = body.receiveShadow = true;
  const mortar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 0.02, 28),
    material(fill),
  );
  mortar.position.set(x, 0.605, z);
  group.add(body, mortar);
}

/** A trena puxada até `value` por cento do comprimento dado. */
export function tape(group, x, y, z, length, value) {
  const measured = (length * value) / 100;
  const yellow = material("#ffffff", {
    map: tapeTexture(measured / 2),
    roughness: 0.5,
  });
  group.add(box(measured, 0.04, 0.5, yellow, x + measured / 2, y, z));
  group.add(
    box(
      0.1,
      0.2,
      0.62,
      material(COLOR.white, { roughness: 0.4 }),
      x - 0.02,
      y + 0.03,
      z,
    ),
  );
  const body = material(COLOR.ink, { roughness: 0.45 });
  group.add(
    rounded(0.85, 0.62, 0.5, 0.2, body, x + measured + 0.4, y + 0.3, z),
  );
  group.add(
    rounded(
      0.5,
      0.36,
      0.52,
      0.12,
      material(COLOR.tape),
      x + measured + 0.4,
      y + 0.3,
      z,
    ),
  );
}

export function slab(group, w, d, color = COLOR.slab, thickness = 0.45) {
  group.add(
    box(
      w,
      thickness,
      d,
      material(color, { map: grain(9, 0.45) }),
      w / 2,
      -thickness / 2,
      d / 2,
    ),
  );
}

/** O apartamento no meio da obra, com a parede da frente baixa para se ver dentro. */
export function apartment() {
  const g = new THREE.Group();
  slab(g, 12, 10.1);
  g.add(
    box(
      4.9,
      0.03,
      3.6,
      material(COLOR.floor, { map: grain(13, 0.45) }),
      2.95,
      0.015,
      2.45,
    ),
  );

  const step = (points) => (u) => points.find(([limit]) => u < limit)?.[1] ?? 0;
  // fundo, com duas janelas; a ponta direita ainda está subindo
  wall(g, {
    x: 0,
    z: 0.23,
    length: 12,
    heights: step([
      [7.5, 7],
      [8.5, 6],
      [9.5, 5],
      [10.5, 3],
      [13, 2],
    ]),
    open: (u, row) =>
      row >= 2 && row <= 4 && ((u > 1.6 && u < 3.6) || (u > 5.2 && u < 7.2)),
  });
  // lateral esquerda
  wall(g, {
    x: 0.23,
    z: 0.46,
    length: 8.54,
    axis: "z",
    heights: step([
      [5, 7],
      [6, 6],
      [7, 4],
      [9, 3],
    ]),
    open: (u, row) => row >= 2 && row <= 4 && u > 2 && u < 4,
  });
  // divisórias
  wall(g, {
    x: 5.6,
    z: 0.46,
    length: 4.3,
    axis: "z",
    heights: step([
      [2, 6],
      [3, 5],
      [5, 4],
    ]),
    open: (u, row) => row < 4 && u > 2.2 && u < 3.6,
  });
  wall(g, {
    x: 0.46,
    z: 4.8,
    length: 3.2,
    heights: step([
      [1.5, 4],
      [2.5, 3],
      [4, 2],
    ]),
  });
  // frente e direita, na primeira fiada
  wall(g, {
    x: 0.46,
    z: 8.77,
    length: 6.2,
    heights: step([
      [3, 2],
      [7, 1],
    ]),
  });
  wall(g, {
    x: 11.77,
    z: 0.46,
    length: 4.5,
    axis: "z",
    heights: step([
      [2, 2],
      [5, 1],
    ]),
  });

  pallet(g, 9.6, 2.6, 3);
  pallet(g, 9.3, 5.0, 2);
  cementBag(g, 7.2, 0, 3.2, 0.3);
  cementBag(g, 7.3, 0.34, 3.15, -0.15);
  cementBag(g, 7.6, 0, 4.3, 1.4);
  bucket(g, 4.2, 6.2);
  bucket(g, 5.1, 6.9, "#c3c8d4");
  block(g, 2.8, BLOCK.h / 2, 6.4, BLOCK.w, 0.5);
  block(g, 2.2, BLOCK.h / 2, 7.1, BLOCK.w, -0.2);
  // o serviço medido da obra inteira: 21%, o mesmo número da tela
  tape(g, 0.45, 0.02, 9.55, 10.4, 21);
  return g;
}
