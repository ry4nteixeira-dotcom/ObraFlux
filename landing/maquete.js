/*
 * Peças da maquete da obra: blocos, laje, materiais e luz.
 * Usadas pela parede animada (parede.js) e pelo gerador das imagens (docs/landing/).
 */
import * as THREE from "./vendor/three.min.js";

export const BLOCK = { w: 1, h: 0.5, d: 0.46, gap: 0.035 };

export const COLOR = {
  concrete: "#d8dbe5",
  slab: "#eef0f6",
  floor: "#dde1ec",
  wood: "#b98a5e",
  steel: "#6d7690",
  ink: "#161c33",
  white: "#ffffff",
  tape: "#ffc72c",
  danger: "#c62d1a",
  dangerSoft: "#fdeae6",
};

// Números sempre iguais: a mesma maquete em toda geração.
export function seeded(seed = 7) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function canvasTexture(size, paint, color = true) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  paint(canvas.getContext("2d"), size);
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Grão de concreto: manchas claras e escuras sobre branco, para tingir com a cor do material. */
export function grain(seed = 3, strength = 1) {
  const random = seeded(seed);
  return canvasTexture(256, (g, size) => {
    g.fillStyle = "#f2f2f2";
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < 2600; i++) {
      const shade = random() < 0.6 ? 150 + random() * 70 : 255;
      g.fillStyle = `rgba(${shade},${shade},${shade},${(0.25 + random() * 0.5) * strength})`;
      const radius = random() * random() * 3.2 + 0.4;
      g.beginPath();
      g.arc(random() * size, random() * size, radius, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** A mesma hachura vermelha da Régua: o custo que passou na frente do serviço. */
export function hatch() {
  return canvasTexture(128, (g, size) => {
    g.fillStyle = COLOR.dangerSoft;
    g.fillRect(0, 0, size, size);
    g.strokeStyle = COLOR.danger;
    g.lineWidth = 7;
    for (let x = -size; x <= size * 2; x += 32) {
      g.beginPath();
      g.moveTo(x, size);
      g.lineTo(x + size, 0);
      g.stroke();
    }
  });
}

/** Trecho de trena visto de cima, com os traços impressos. */
export function tapeTexture(units) {
  const texture = canvasTexture(512, (g, size) => {
    g.fillStyle = COLOR.tape;
    g.fillRect(0, 0, size, size);
    g.fillStyle = COLOR.ink;
    for (let i = 0; i < 20; i++) {
      const x = (i * size) / 20;
      const height =
        i % 10 === 0 ? size * 0.75 : i % 5 === 0 ? size * 0.55 : size * 0.3;
      g.fillRect(x, 0, i % 10 === 0 ? 8 : 4, height);
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(units, 1);
  return texture;
}

export function material(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.92,
    metalness: 0,
    ...options,
  });
}

export function blockGeometry(width = BLOCK.w) {
  return new THREE.RoundedBoxGeometry(
    width - BLOCK.gap,
    BLOCK.h - BLOCK.gap,
    BLOCK.d,
    2,
    0.035,
  );
}

export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function rounded(w, h, d, radius, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(
    new THREE.RoundedBoxGeometry(w, h, d, 3, radius),
    mat,
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Câmera sem perspectiva, como uma maquete vista de cima e de canto. */
export function isoCamera(azimuth = 45, elevation = 32) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const a = (azimuth * Math.PI) / 180;
  const e = (elevation * Math.PI) / 180;
  camera.userData.direction = new THREE.Vector3(
    Math.sin(a) * Math.cos(e),
    Math.sin(e),
    Math.cos(a) * Math.cos(e),
  );
  return camera;
}

/** Enquadra a caixa dada (centro e cantos) na proporção do desenho. */
export function frame(camera, min, max, aspect, margin = 1.04) {
  const center = new THREE.Vector3(
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  );
  camera.position.copy(center).addScaledVector(camera.userData.direction, 60);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  let left = Infinity;
  let right = -Infinity;
  let bottom = Infinity;
  let top = -Infinity;
  const inverse = camera.matrixWorldInverse;
  for (const x of [min[0], max[0]])
    for (const y of [min[1], max[1]])
      for (const z of [min[2], max[2]]) {
        const p = new THREE.Vector3(x, y, z).applyMatrix4(inverse);
        left = Math.min(left, p.x);
        right = Math.max(right, p.x);
        bottom = Math.min(bottom, p.y);
        top = Math.max(top, p.y);
      }
  let halfW = ((right - left) / 2) * margin;
  let halfH = ((top - bottom) / 2) * margin;
  if (halfW / halfH > aspect) halfH = halfW / aspect;
  else halfW = halfH * aspect;
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  Object.assign(camera, {
    left: cx - halfW,
    right: cx + halfW,
    top: cy + halfH,
    bottom: cy - halfH,
  });
  camera.updateProjectionMatrix();
}

const LAY = 0.42;
const pose = new THREE.Object3D();

/**
 * Assenta blocos um a um. Cada item diz onde fica (`at`), o giro e quando começa (`start`, em s):
 * o bloco aparece acima do lugar, um pouco atrás na fiada, desce e cede de leve ao encostar.
 */
export function lay(mesh, items, t) {
  items.forEach(({ at, turn = 0, start }, i) => {
    const local = Math.min(1, Math.max(0, (t - start) / LAY));
    const travel = Math.min(1, local / 0.72);
    const left = (1 - travel) ** 3;
    const press =
      local > 0.72 ? Math.sin(((local - 0.72) / 0.28) * Math.PI) : 0;
    pose.position.set(
      at[0] - left * 0.35 * Math.cos(turn),
      at[1] + left * 1.1,
      at[2] + left * 0.35 * Math.sin(turn),
    );
    pose.rotation.set(0, turn, left * 0.12);
    pose.scale.set(1 + press * 0.025, 1 - press * 0.1, 1);
    if (local === 0) pose.scale.setScalar(0);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

export const LAY_TIME = LAY;
