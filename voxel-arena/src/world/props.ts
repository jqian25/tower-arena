import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { landmarks } from '../../landmarks.js'

const loader = new GLTFLoader()

const files: Record<string, string> = {
  tower: 'building_tower_A_blue.gltf',
  harbor: 'building_watermill_blue.gltf',
  ruins: 'building_church_blue.gltf',
  desert: 'building_well_blue.gltf',
  grove: 'building_home_A_blue.gltf',
  snow: 'building_windmill_blue.gltf'
}

function buildRangeExterior() {
  const group = new THREE.Group()
  const wall = new THREE.MeshStandardMaterial({ color: '#3a3e44', roughness: 0.9 })
  const roof = new THREE.MeshStandardMaterial({ color: '#141618', roughness: 0.92 })
  const trim = new THREE.MeshStandardMaterial({ color: '#5c221c', roughness: 0.8 })
  const body = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.3, 7.2), wall)
  body.position.y = 1.65
  const top = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.38, 7.8), roof)
  top.position.y = 3.45
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.15, 0.16), trim)
  door.position.set(0, 1.08, 3.68)
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 0.12), trim)
  sign.position.set(0, 2.7, 3.7)
  group.add(body, top, door, sign)
  return group
}

export const landmarkModels = new Map<string, THREE.Object3D>()

export function loadLandmarkProps(scene: THREE.Scene, ground: (x: number, z: number) => number) {
  for (const mark of landmarks) {
    if (mark.id === 'range') {
      const model = buildRangeExterior()
      model.userData.groundOffset = 0
      model.position.set(mark.x, ground(mark.x, mark.z), mark.z)
      landmarkModels.set(mark.id, model)
      scene.add(model)
      continue
    }
    const file = files[mark.id]
    if (!file) continue
    loader.load(`props/${file}`, gltf => {
      const model = gltf.scene
      const box = new THREE.Box3().setFromObject(model)
      const size = box.getSize(new THREE.Vector3())
      const span = Math.max(size.x, size.y, size.z, 0.001)
      const fit = 9 / span
      model.scale.setScalar(fit)
      const offset = 0.5 - box.min.y * fit
      model.userData.groundOffset = offset
      model.position.set(mark.x, ground(mark.x, mark.z) + offset, mark.z)
      landmarkModels.set(mark.id, model)
      scene.add(model)
    })
  }
}

export function seatLandmarks(ground: (x: number, z: number) => number) {
  for (const [id, model] of landmarkModels) {
    const mark = landmarks.find(item => item.id === id)
    const offset = model.userData.groundOffset
    if (!mark || typeof offset !== 'number') continue
    model.position.y = ground(mark.x, mark.z) + offset
  }
}
