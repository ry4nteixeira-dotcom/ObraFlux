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
} from '../../landing/maquete.js'
import {
  apartment,
  block,
  bucket,
  cementBag,
  pallet,
  slab,
  tape,
  wall,
} from '../../landing/apartamento.js'
import { buildWall } from '../../landing/parede-obra.js'

const concrete = material('#ffffff', {
  map: grain(3),
  bumpMap: grain(5),
  bumpScale: 1.5,
})
const geometries = new Map()

/** Transforma os blocos anotados em peças prontas. */
function built(group) {
  for (const { at, width, turn, tint } of group.userData.bricks ?? []) {
    if (!geometries.has(width)) geometries.set(width, blockGeometry(width))
    const paint = concrete.clone()
    paint.color.copy(tint)
    const mesh = new THREE.Mesh(geometries.get(width), paint)
    mesh.position.set(...at)
    mesh.rotation.y = turn
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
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

export const scenes = {
  maquete() {
    const scene = new THREE.Scene()
    scene.add(built(apartment()))
    ground(scene, -0.46)
    return {
      scene,
      width: 1440,
      height: 1040,
      box: [
        [0, -0.45, 0],
        [12, 3.6, 10.1],
      ],
      azimuth: 34,
      elevation: 34,
    }
  },

  // orçamento: o material que entra na conta
  material() {
    const scene = new THREE.Scene()
    const g = new THREE.Group()
    pallet(g, 0, 0, 3)
    cementBag(g, 1.75, 0, 0.2, 1.35)
    cementBag(g, 1.72, 0.34, 0.22, 1.55)
    cementBag(g, 1.35, 0, 1.25, 0.35)
    scene.add(built(g))
    ground(scene, -0.001)
    return {
      scene,
      width: 640,
      height: 520,
      box: [
        [-1.1, 0, -0.8],
        [2.4, 1.8, 1.7],
      ],
      azimuth: 36,
      elevation: 30,
    }
  },

  // aceite: o vão com a porta, pronta para o cliente
  porta() {
    const scene = new THREE.Scene()
    const g = new THREE.Group()
    slab(g, 4.4, 2.2, COLOR.slab, 0.3)
    wall(g, {
      x: 0.2,
      z: 0.6,
      length: 4,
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
    scene.add(built(g))
    ground(scene, -0.31)
    return {
      scene,
      width: 640,
      height: 640,
      box: [
        [0, -0.3, 0],
        [4.4, 3.5, 2.2],
      ],
      azimuth: 28,
      elevation: 22,
    }
  },

  // equipe: a fiada do dia
  dia() {
    const scene = new THREE.Scene()
    const g = new THREE.Group()
    slab(g, 4.2, 2.6, COLOR.slab, 0.3)
    wall(g, {
      x: 0.3,
      z: 0.7,
      length: 3.6,
      heights: (u) => (u < 1.6 ? 4 : u < 2.6 ? 3 : 2),
    })
    bucket(g, 1.0, 1.9)
    block(g, 2.5, BLOCK.h / 2, 1.8, BLOCK.w, 0.35)
    block(g, 2.55, BLOCK.h * 1.5, 1.8, BLOCK.w, 0.15)
    // a colher de pedreiro apoiada na fiada que está subindo
    const steel = material('#c9cedb', { roughness: 0.35, metalness: 0.4 })
    g.add(box(0.62, 0.035, 0.32, steel, 3.2, 1.04, 0.7))
    g.add(box(0.06, 0.16, 0.06, material(COLOR.ink), 3.55, 1.12, 0.7))
    g.add(rounded(0.4, 0.13, 0.13, 0.06, material(COLOR.wood), 3.75, 1.2, 0.7))
    scene.add(built(g))
    ground(scene, -0.31)
    return {
      scene,
      width: 640,
      height: 520,
      box: [
        [0, -0.3, 0],
        [4.2, 2.1, 2.6],
      ],
      azimuth: 34,
      elevation: 30,
    }
  },

  // convite final: a próxima obra, só a laje e a primeira fiada
  fundacao() {
    const scene = new THREE.Scene()
    const g = new THREE.Group()
    slab(g, 10, 7)
    wall(g, {
      x: 0,
      z: 0.23,
      length: 10,
      heights: (u) => (u < 2 ? 3 : u < 3 ? 2 : 1),
    })
    wall(g, {
      x: 0.23,
      z: 0.46,
      length: 6.54,
      axis: 'z',
      heights: (u) => (u < 1.5 ? 2 : u < 4 ? 1 : 0),
    })
    pallet(g, 7.3, 2.6, 3)
    pallet(g, 7.6, 4.6, 3)
    cementBag(g, 4.6, 0, 3.4, 0.4)
    cementBag(g, 4.65, 0.34, 3.38, 0.2)
    bucket(g, 2.4, 2.6)
    tape(g, 0.6, 0.02, 6.1, 9, 8)
    scene.add(built(g))
    ground(scene, -0.46)
    return {
      scene,
      width: 1120,
      height: 800,
      box: [
        [0, -0.45, 0],
        [10, 2, 7],
      ],
      azimuth: 34,
      elevation: 32,
    }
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
