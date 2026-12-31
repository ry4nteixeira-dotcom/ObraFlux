// As cenas que viram imagens da landing (ver README.md). Cada uma devolve a cena, o tamanho e o enquadramento.
import * as THREE from '../../landing/vendor/three.min.js'
import {
  BLOCK,
  COLOR,
  blockGeometry,
  box,
  grain,
  material,
  rounded,
  seeded,
  tapeTexture,
} from '../../landing/maquete.js'
import { buildWall } from '../../landing/parede-obra.js'

const concrete = () => material(COLOR.concrete, { map: grain(3), bumpMap: grain(5), bumpScale: 1.5 })
const blocks = concrete()
const geometries = new Map()
const random = seeded(11)

function block(group, x, y, z, width = BLOCK.w, turn = 0) {
  if (!geometries.has(width)) geometries.set(width, blockGeometry(width))
  const tint = blocks.clone()
  tint.color.offsetHSL(0, 0, (random() - 0.5) * 0.07)
  const mesh = new THREE.Mesh(geometries.get(width), tint)
  mesh.position.set(x, y, z)
  mesh.rotation.y = turn
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)
}

/**
 * Parede em amarração, do ponto (x, z) ao longo de um eixo. `heights(u)` diz quantas fiadas há
 * em cada posição, e `open(u, row)` abre vão de porta ou janela.
 */
function wall(group, { x, z, length, axis = 'x', heights, open = () => false, base = 0 }) {
  for (let row = 0; row < 12; row++) {
    const shift = row % 2 ? 0.5 : 0
    for (let start = -shift; start < length; start += 1) {
      const from = Math.max(start, 0)
      const to = Math.min(start + 1, length)
      const width = to - from
      const u = from + width / 2
      if (width < 0.4 || row >= heights(u) || open(u, row)) continue
      const y = base + BLOCK.h * (row + 0.5)
      if (axis === 'x') block(group, x + u, y, z, width)
      else block(group, x, y, z + u, width, -Math.PI / 2)
    }
  }
}

function pallet(group, x, z, layers = 3) {
  const wood = material(COLOR.wood)
  for (const dz of [-0.55, 0, 0.55]) group.add(box(1.9, 0.14, 0.22, wood, x, 0.07, z + dz))
  group.add(box(1.9, 0.09, 1.4, wood, x, 0.19, z))
  for (let layer = 0; layer < layers; layer++)
    for (const dx of [-0.47, 0.47])
      for (const dz of [-0.47, 0, 0.47]) {
        if (layer === layers - 1 && dx > 0 && dz > 0) continue
        block(group, x + dx, 0.235 + BLOCK.h * (layer + 0.5), z + dz, 0.94)
      }
}

function cementBag(group, x, y, z, turn = 0) {
  const bag = new THREE.Group()
  bag.add(rounded(1.15, 0.34, 0.72, 0.15, material('#d9cdb8'), 0, 0, 0))
  bag.add(rounded(0.3, 0.352, 0.73, 0.14, material('#1f35b5'), 0.05, 0, 0))
  bag.position.set(x, y + 0.17, z)
  bag.rotation.y = turn
  group.add(bag)
}

function bucket(group, x, z, fill = '#8b93a8') {
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.26, 0.6, 28, 1, false),
    material(COLOR.steel, { roughness: 0.6 }),
  )
  body.position.set(x, 0.3, z)
  body.castShadow = body.receiveShadow = true
  const mortar = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 28), material(fill))
  mortar.position.set(x, 0.605, z)
  group.add(body, mortar)
}

/** A trena puxada até `value` por cento do comprimento dado. */
function tape(group, x, y, z, length, value) {
  const measured = (length * value) / 100
  const yellow = material('#ffffff', { map: tapeTexture(measured / 2), roughness: 0.5 })
  group.add(box(measured, 0.04, 0.5, yellow, x + measured / 2, y, z))
  group.add(box(0.1, 0.2, 0.62, material(COLOR.white, { roughness: 0.4 }), x - 0.02, y + 0.03, z))
  const body = material(COLOR.ink, { roughness: 0.45 })
  group.add(rounded(0.85, 0.62, 0.5, 0.2, body, x + measured + 0.4, y + 0.3, z))
  group.add(rounded(0.5, 0.36, 0.52, 0.12, material(COLOR.tape), x + measured + 0.4, y + 0.3, z))
}

function slab(group, w, d, color = COLOR.slab, thickness = 0.45) {
  group.add(box(w, thickness, d, material(color, { map: grain(9, 0.45) }), w / 2, -thickness / 2, d / 2))
}

function ground(scene, y) {
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.ShadowMaterial({ opacity: 0.55, color: '#070d33' }),
  )
  plane.rotation.x = -Math.PI / 2
  plane.position.y = y
  plane.receiveShadow = true
  scene.add(plane)
}

/** O apartamento no meio da obra, com a parede da frente baixa para se ver dentro. */
function apartment() {
  const g = new THREE.Group()
  slab(g, 12, 10.1)
  g.add(box(4.9, 0.03, 3.6, material(COLOR.floor, { map: grain(13, 0.45) }), 2.95, 0.015, 2.45))

  const step = (points) => (u) => points.find(([limit]) => u < limit)?.[1] ?? 0
  // fundo, com duas janelas; a ponta direita ainda está subindo
  wall(g, {
    x: 0, z: 0.23, length: 12,
    heights: step([[7.5, 7], [8.5, 6], [9.5, 5], [10.5, 3], [13, 2]]),
    open: (u, row) => row >= 2 && row <= 4 && ((u > 1.6 && u < 3.6) || (u > 5.2 && u < 7.2)),
  })
  // lateral esquerda
  wall(g, {
    x: 0.23, z: 0.46, length: 8.54, axis: 'z',
    heights: step([[5, 7], [6, 6], [7, 4], [9, 3]]),
    open: (u, row) => row >= 2 && row <= 4 && u > 2 && u < 4,
  })
  // divisórias
  wall(g, {
    x: 5.6, z: 0.46, length: 4.3, axis: 'z',
    heights: step([[2, 6], [3, 5], [5, 4]]),
    open: (u, row) => row < 4 && u > 2.2 && u < 3.6,
  })
  wall(g, {
    x: 0.46, z: 4.8, length: 3.2,
    heights: step([[1.5, 4], [2.5, 3], [4, 2]]),
  })
  // frente e direita, na primeira fiada
  wall(g, { x: 0.46, z: 8.77, length: 6.2, heights: step([[3, 2], [7, 1]]) })
  wall(g, { x: 11.77, z: 0.46, length: 4.5, axis: 'z', heights: step([[2, 2], [5, 1]]) })

  pallet(g, 9.6, 2.6, 3)
  pallet(g, 9.3, 5.0, 2)
  cementBag(g, 7.2, 0, 3.2, 0.3)
  cementBag(g, 7.3, 0.34, 3.15, -0.15)
  cementBag(g, 7.6, 0, 4.3, 1.4)
  bucket(g, 4.2, 6.2)
  bucket(g, 5.1, 6.9, '#c3c8d4')
  block(g, 2.8, BLOCK.h / 2, 6.4, BLOCK.w, 0.5)
  block(g, 2.2, BLOCK.h / 2, 7.1, BLOCK.w, -0.2)
  // o serviço medido da obra inteira: 21%, o mesmo número da tela
  tape(g, 0.45, 0.02, 9.55, 10.4, 21)
  return g
}

export const scenes = {
  maquete() {
    const scene = new THREE.Scene()
    scene.add(apartment())
    ground(scene, -0.46)
    return { scene, width: 1440, height: 1040, box: [[0, -0.45, 0], [12, 3.6, 10.1]], azimuth: 34, elevation: 34 }
  },

  // orçamento: o material que entra na conta
  material() {
    const scene = new THREE.Scene()
    const g = new THREE.Group()
    pallet(g, 0, 0, 3)
    cementBag(g, 1.75, 0, 0.2, 1.35)
    cementBag(g, 1.72, 0.34, 0.22, 1.55)
    cementBag(g, 1.35, 0, 1.25, 0.35)
    scene.add(g)
    ground(scene, -0.001)
    return { scene, width: 640, height: 520, box: [[-1.1, 0, -0.8], [2.4, 1.8, 1.7]], azimuth: 36, elevation: 30 }
  },

  // aceite: o vão com a porta, pronta para o cliente
  porta() {
    const scene = new THREE.Scene()
    const g = new THREE.Group()
    slab(g, 4.4, 2.2, COLOR.slab, 0.3)
    wall(g, {
      x: 0.2, z: 0.6, length: 4,
      heights: () => 7,
      open: (u, row) => row < 6 && u > 1.1 && u < 2.9,
    })
    const frameWood = material(COLOR.white, { roughness: 0.5 })
    g.add(box(0.12, 3.05, 0.56, frameWood, 1.26, 1.52, 0.6))
    g.add(box(0.12, 3.05, 0.56, frameWood, 2.94, 1.52, 0.6))
    g.add(box(1.8, 0.12, 0.56, frameWood, 2.1, 3.0, 0.6))
    const door = new THREE.Group()
    door.add(box(1.52, 2.9, 0.09, material(COLOR.wood, { roughness: 0.6 }), 0.76, 1.46, 0))
    door.add(box(0.09, 0.09, 0.22, material(COLOR.ink), 1.32, 1.4, 0))
    door.position.set(1.34, 0, 0.82)
    door.rotation.y = -0.75
    g.add(door)
    scene.add(g)
    ground(scene, -0.31)
    return { scene, width: 640, height: 640, box: [[0, -0.3, 0], [4.4, 3.5, 2.2]], azimuth: 28, elevation: 22 }
  },

  // equipe: a fiada do dia
  dia() {
    const scene = new THREE.Scene()
    const g = new THREE.Group()
    slab(g, 4.2, 2.6, COLOR.slab, 0.3)
    wall(g, { x: 0.3, z: 0.7, length: 3.6, heights: (u) => (u < 1.6 ? 4 : u < 2.6 ? 3 : 2) })
    bucket(g, 1.0, 1.9)
    block(g, 2.5, BLOCK.h / 2, 1.8, BLOCK.w, 0.35)
    block(g, 2.55, BLOCK.h * 1.5, 1.8, BLOCK.w, 0.15)
    // a colher de pedreiro apoiada na fiada que está subindo
    const steel = material('#c9cedb', { roughness: 0.35, metalness: 0.4 })
    g.add(box(0.62, 0.035, 0.32, steel, 3.2, 1.04, 0.7))
    g.add(box(0.06, 0.16, 0.06, material(COLOR.ink), 3.55, 1.12, 0.7))
    g.add(rounded(0.4, 0.13, 0.13, 0.06, material(COLOR.wood), 3.75, 1.2, 0.7))
    scene.add(g)
    ground(scene, -0.31)
    return { scene, width: 640, height: 520, box: [[0, -0.3, 0], [4.2, 2.1, 2.6]], azimuth: 34, elevation: 30 }
  },

  // convite final: a próxima obra, só a laje e a primeira fiada
  fundacao() {
    const scene = new THREE.Scene()
    const g = new THREE.Group()
    slab(g, 10, 7)
    wall(g, { x: 0, z: 0.23, length: 10, heights: (u) => (u < 2 ? 3 : u < 3 ? 2 : 1) })
    wall(g, { x: 0.23, z: 0.46, length: 6.54, axis: 'z', heights: (u) => (u < 1.5 ? 2 : u < 4 ? 1 : 0) })
    pallet(g, 7.3, 2.6, 3)
    pallet(g, 7.6, 4.6, 3)
    cementBag(g, 4.6, 0, 3.4, 0.4)
    cementBag(g, 4.65, 0.34, 3.38, 0.2)
    bucket(g, 2.4, 2.6)
    tape(g, 0.6, 0.02, 6.1, 9, 8)
    scene.add(g)
    ground(scene, -0.46)
    return { scene, width: 1120, height: 800, box: [[0, -0.45, 0], [10, 2, 7]], azimuth: 34, elevation: 32 }
  },

  // a parede da etapa, parada: aparece antes do 3D chegar e onde ele não roda
  parede() {
    const scene = new THREE.Scene()
    const wallScene = buildWall()
    wallScene.finish()
    scene.add(wallScene.group)
    ground(scene, -0.21)
    return { scene, width: 1120, height: 880, ...wallScene.view }
  },
}
