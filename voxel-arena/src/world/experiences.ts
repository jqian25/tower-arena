import * as THREE from 'three'
import Control from '../control'
import { arena } from '../arena/net'

// Course rhythm started from multiplayeragent/obby-tower (MIT): checkpoints,
// moving pads, a spinner, and a fall reset. The path is a straight dark climb,
// not their round tower, and the last three gaps change each visit the way
// Obbyverse (MIT) rebuilds a course. The yard is a block factory, not a casino.

type Kind = 'start' | 'stair' | 'check' | 'mover' | 'beam' | 'spin' | 'jump' | 'lift' | 'tail' | 'top'
type Machine = 'dropper' | 'belt' | 'furnace'

type Spec = {
  kind: Kind
  w: number
  d: number
  h: number
  gap: number
  rise: number
  color: string
  move?: { axis: 'x' | 'y'; amp: number; period: number; phase: number }
}

type Pad = {
  mesh: THREE.Mesh
  kind: Kind
  w: number
  d: number
  h: number
  base: THREE.Vector3
  move?: { axis: 'x' | 'y'; amp: number; period: number; phase: number }
}

const SPECS: Spec[] = [
  { kind: 'start', w: 6, d: 6, h: 0.7, gap: 0, rise: 0, color: '#4e5258' },
  { kind: 'stair', w: 2.8, d: 1.5, h: 0.4, gap: 0.3, rise: 0.5, color: '#3a3e44' },
  { kind: 'stair', w: 2.8, d: 1.5, h: 0.4, gap: 0.3, rise: 0.5, color: '#2c3036' },
  { kind: 'stair', w: 2.8, d: 1.5, h: 0.4, gap: 0.3, rise: 0.5, color: '#3a3e44' },
  { kind: 'check', w: 4.2, d: 4.2, h: 0.55, gap: 1.4, rise: 0.65, color: '#1e5a2a' },
  { kind: 'mover', w: 2.6, d: 2.6, h: 0.45, gap: 2.2, rise: 0.4, color: '#5c221c', move: { axis: 'x', amp: 1.8, period: 2.8, phase: 0.2 } },
  { kind: 'mover', w: 2.6, d: 2.6, h: 0.45, gap: 2.3, rise: 0.45, color: '#7a2218', move: { axis: 'x', amp: 2.1, period: 2.4, phase: 1.4 } },
  { kind: 'beam', w: 1.05, d: 6.2, h: 0.4, gap: 1.8, rise: 0.3, color: '#141618' },
  { kind: 'spin', w: 4.4, d: 4.4, h: 0.5, gap: 2.1, rise: 0.55, color: '#4e5258' },
  { kind: 'check', w: 4, d: 4, h: 0.55, gap: 1.8, rise: 0.6, color: '#1e5a2a' },
  { kind: 'jump', w: 2.2, d: 2.2, h: 0.4, gap: 2.15, rise: 0.45, color: '#6a3030' },
  { kind: 'jump', w: 2, d: 2, h: 0.4, gap: 2.25, rise: 0.5, color: '#7a2218' },
  { kind: 'lift', w: 2.6, d: 2.6, h: 0.45, gap: 2, rise: 0.9, color: '#1a5c68', move: { axis: 'y', amp: 1.15, period: 3.2, phase: 0.4 } },
  { kind: 'lift', w: 2.6, d: 2.6, h: 0.45, gap: 2.1, rise: 0.95, color: '#2a4048', move: { axis: 'y', amp: 1.25, period: 2.7, phase: 1.7 } },
  { kind: 'tail', w: 2.1, d: 2.1, h: 0.4, gap: 2.1, rise: 0.5, color: '#5c221c' },
  { kind: 'tail', w: 1.9, d: 1.9, h: 0.4, gap: 2.2, rise: 0.5, color: '#7a2218' },
  { kind: 'tail', w: 1.8, d: 1.8, h: 0.4, gap: 2.3, rise: 0.55, color: '#4e5258' },
  { kind: 'top', w: 5.5, d: 5.5, h: 0.6, gap: 2, rise: 0.7, color: '#c4a07a' }
]

function sign(text: string, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#141618'
    ctx.fillRect(0, 0, 256, 64)
    ctx.fillStyle = '#f3e6cf'
    ctx.font = 'bold 36px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 128, 34)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.encoding = THREE.sRGBEncoding
  const face = new THREE.MeshBasicMaterial({ map })
  face.fog = false
  return new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.12), face)
}

function stone(color: string) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
}

export function createExperiences(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  control: Control,
  ground: (x: number, z: number) => number,
  note: (text: string) => void,
  fainted: () => boolean
) {
  const button = document.querySelector<HTMLButtonElement>('#gig')
  const plaza = { x: 32, z: -22 }
  const deckY = 16
  const root = new THREE.Group()
  const course = new THREE.Group()
  const yard = new THREE.Group()
  const plot = new THREE.Group()
  root.add(course, yard, plot)
  root.position.set(plaza.x, 32, plaza.z)
  course.position.set(0, deckY + 7, -2)
  yard.position.set(18, deckY, 1)
  plot.position.set(-16, deckY, 2)
  scene.add(root)

  const pads: Pad[] = []
  const tails: Pad[] = []
  let topPad: Pad | null = null
  let anchorZ = 0
  let anchorY = 0
  const bars: { mesh: THREE.Mesh; x: number; y: number; z: number }[] = []

  let zCursor = 0
  let yCursor = 0
  for (const spec of SPECS) {
    if (spec.kind === 'tail') {
      anchorZ = zCursor
      anchorY = yCursor
    }
    zCursor += spec.gap + spec.d / 2
    yCursor += spec.rise
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, spec.d), stone(spec.color))
    const base = new THREE.Vector3(0, yCursor, zCursor)
    mesh.position.copy(base)
    course.add(mesh)
    const pad: Pad = { mesh, kind: spec.kind, w: spec.w, d: spec.d, h: spec.h, base, move: spec.move }
    pads.push(pad)
    if (spec.kind === 'tail') tails.push(pad)
    if (spec.kind === 'top') topPad = pad
    if (spec.kind === 'check' || spec.kind === 'start') {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.6, 0.16), stone('#c4a07a'))
      pole.position.set(spec.w / 2 - 0.2, yCursor + 0.9, zCursor)
      course.add(pole)
    }
    if (spec.kind === 'spin') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.28, 0.28), stone('#141618'))
      bar.position.set(0, yCursor + 1.15, zCursor)
      course.add(bar)
      bars.push({ mesh: bar, x: 0, y: yCursor + 1.15, z: zCursor })
    }
    zCursor += spec.d / 2
  }

  const placeTail = (run: number) => {
    let z = anchorZ
    let y = anchorY
    for (let i = 0; i < tails.length; i++) {
      const pad = tails[i]
      const gap = 1.85 + ((run + i * 2) % 3) * 0.55
      z += gap + pad.d / 2
      y += 0.48
      pad.base.set(0, y, z)
      pad.mesh.position.copy(pad.base)
      z += pad.d / 2
    }
    if (topPad) {
      z += 2 + topPad.d / 2
      y += 0.7
      topPad.base.set(0, y, z)
      topPad.mesh.position.copy(topPad.base)
    }
  }
  placeTail(1)

  const yardMat = stone('#3a2418')
  const yardFloor = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 10), yardMat)
  yardFloor.position.y = 0.2
  const fenceMat = stone('#2c3036')
  const fenceZ = new THREE.Mesh(new THREE.BoxGeometry(14, 1.3, 0.25), fenceMat)
  fenceZ.position.set(0, 0.9, -5)
  const fenceX1 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.3, 10), fenceMat)
  fenceX1.position.set(-7, 0.9, 0)
  const fenceX2 = fenceX1.clone()
  fenceX2.position.x = 7
  const belt = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.18, 1.3), stone('#1a1c1e'))
  belt.position.set(0.4, 0.7, -1.4)
  belt.visible = false
  const spout = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.4, 0.8), stone('#4e5258'))
  spout.position.set(-4.6, 2.2, -1.4)
  spout.visible = false
  const furnace = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, 1.3), stone('#7a2218'))
  furnace.position.set(5.1, 1.15, -1.4)
  furnace.visible = false
  const stands: { id: Machine; mesh: THREE.Mesh }[] = [
    { id: 'dropper', mesh: new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), stone('#5c221c')) },
    { id: 'belt', mesh: new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), stone('#1a5c68')) },
    { id: 'furnace', mesh: new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), stone('#7a2218')) }
  ]
  stands[0].mesh.position.set(-3.2, 0.85, 2.2)
  stands[1].mesh.position.set(0, 0.85, 2.2)
  stands[2].mesh.position.set(3.2, 0.85, 2.2)
  const yardSign = sign('小厂', 2.4, 0.7)
  yardSign.position.set(0, 2.1, 4.7)
  yard.add(yardFloor, fenceZ, fenceX1, fenceX2, belt, spout, furnace, yardSign, ...stands.map(item => item.mesh))

  const slab = new THREE.Mesh(new THREE.BoxGeometry(10, 0.3, 10), stone('#2a2d31'))
  slab.position.y = 0.15
  const plotSign = sign('搭建坪', 2.8, 0.75)
  plotSign.position.set(0, 1.8, -4.6)
  const postMat = stone('#3a3e44')
  for (const [x, z] of [[-4.6, -4.6], [4.6, -4.6], [-4.6, 4.6], [4.6, 4.6]] as const) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.4, 0.4), postMat)
    post.position.set(x, 0.8, z)
    plot.add(post)
  }
  plot.add(slab, plotSign)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(46, 0.45, 18), stone('#2a2d31'))
  deck.position.set(2, deckY - 0.2, 0)
  root.add(deck)
  for (const [x, z] of [[-20, -8], [24, -8], [-20, 8], [24, 8]] as const) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, deckY, 0.8), stone('#1a1c1e'))
    pillar.position.set(x, deckY / 2, z)
    root.add(pillar)
  }
  const groundSign = sign('广场', 3.4, 0.95)
  groundSign.position.set(0, 3.4, 5)
  const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.2, 0.3), stone('#1a1c1e'))
  signPost.position.set(0, 1.6, 5)
  root.add(groundSign, signPost)

  const archMat = stone('#4e5258')
  const towerSign = sign('障碍塔', 2.6, 0.75)
  towerSign.position.set(0, 3.2, -1.2)
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, 0.4), archMat)
  left.position.set(-1.6, 1.6, -1.2)
  const right = left.clone()
  right.position.x = 1.6
  course.add(towerSign, left, right)

  let seated = false
  let mode: 'obby' | 'yard' | null = null
  let vy = 0
  let checkpoint = new THREE.Vector3()
  let checkFloor = 0
  let run = 1
  let finished = false
  let hinted = false
  let ride: Pad | null = null
  let rideX = 0
  let rideY = 0
  const owned: Record<Machine, boolean> = { dropper: false, belt: false, furnace: false }
  const drops: { mesh: THREE.Mesh; x: number; y: number; age: number }[] = []
  let dropIn = 0
  const clock = new THREE.Clock()

  const seat = () => {
    const y = ground(plaza.x, plaza.z)
    root.position.set(plaza.x, y, plaza.z)
    course.position.set(0, deckY + 7, -2)
    yard.position.set(18, deckY, 1)
    plot.position.set(-16, deckY, 2)
  }

  const worldOf = (pad: Pad) => {
    const shift = shiftOf(pad, clock.getElapsedTime())
    return new THREE.Vector3(
      root.position.x + course.position.x + pad.base.x + shift.x,
      root.position.y + course.position.y + pad.base.y + shift.y,
      root.position.z + course.position.z + pad.base.z
    )
  }

  const shiftOf = (pad: Pad, time: number) => {
    if (!pad.move) return { x: 0, y: 0 }
    const wave = Math.sin((time / pad.move.period + pad.move.phase) * Math.PI * 2) * pad.move.amp
    if (pad.move.axis === 'x') return { x: wave, y: 0 }
    return { x: 0, y: wave }
  }

  const animatePads = () => {
    const time = clock.getElapsedTime()
    for (const pad of pads) {
      const shift = shiftOf(pad, time)
      pad.mesh.position.set(pad.base.x + shift.x, pad.base.y + shift.y, pad.base.z)
      if (ride === pad) {
        camera.position.x += shift.x - rideX
        camera.position.y += shift.y - rideY
        rideX = shift.x
        rideY = shift.y
      }
    }
    for (const bar of bars) {
      bar.mesh.rotation.y = time * 1.7
      bar.mesh.position.set(bar.x, bar.y, bar.z)
    }
  }

  const landOn = (pad: Pad) => {
    const at = worldOf(pad)
    const top = at.y + pad.h / 2
    camera.position.y = top + 1.62
    vy = 0
    control.isJumping = false
    control.velocity.y = 0
    ride = pad
    const shift = shiftOf(pad, clock.getElapsedTime())
    rideX = shift.x
    rideY = shift.y
    if (pad.kind === 'check' || pad.kind === 'start' || pad.kind === 'top') {
      checkpoint = camera.position.clone()
      checkFloor = top
    }
    if (pad.kind === 'top' && !finished) {
      finished = true
      arena.send({ type: 'gig', kind: 'obby' })
      note('到顶了。按「离开」回广场。')
    }
  }

  const collideCourse = (prevY: number) => {
    const x = camera.position.x
    const y = camera.position.y
    const z = camera.position.z
    let landed: Pad | null = null
    if (vy <= 0) {
      for (const pad of pads) {
        const at = worldOf(pad)
        const top = at.y + pad.h / 2
        const feet = y - 1.62
        const prevFeet = prevY - 1.62
        const inside = Math.abs(x - at.x) <= pad.w / 2 + 0.15 && Math.abs(z - at.z) <= pad.d / 2 + 0.15
        if (!inside) continue
        if (prevFeet >= top - 0.08 && feet <= top + 0.25) landed = pad
      }
    }
    if (landed) landOn(landed)
    else ride = null
    const time = clock.getElapsedTime()
    for (const bar of bars) {
      const angle = time * 1.7
      const wx = x - (root.position.x + course.position.x + bar.x)
      const wz = z - (root.position.z + course.position.z + bar.z)
      const localX = Math.cos(angle) * wx - Math.sin(angle) * wz
      const localZ = Math.sin(angle) * wx + Math.cos(angle) * wz
      const barY = root.position.y + course.position.y + bar.y
      if (Math.abs(localZ) < 0.45 && Math.abs(localX) < 3.5 && Math.abs(y - 0.35 - barY) < 0.55) {
        const push = localZ >= 0 ? 0.8 : -0.8
        camera.position.x += Math.sin(angle) * push
        camera.position.z += Math.cos(angle) * push
        vy = 6
        ride = null
      }
    }
    if (camera.position.y < checkFloor - 6) {
      camera.position.copy(checkpoint)
      vy = 0
      control.isJumping = false
      control.velocity.y = 0
      note('掉下去了，回到上一处标记')
    }
  }

  const yardOrigin = () => new THREE.Vector3(
    root.position.x + yard.position.x,
    root.position.y + yard.position.y,
    root.position.z + yard.position.z
  )

  const stepYard = (dt: number) => {
    const origin = yardOrigin()
    const heldY = camera.position.y
    control.control.moveForward(control.velocity.x * dt)
    control.control.moveRight(control.velocity.z * dt)
    camera.position.y = heldY
    const localX = camera.position.x - origin.x
    const localZ = camera.position.z - origin.z
    camera.position.x = origin.x + Math.min(6.2, Math.max(-6.2, localX))
    camera.position.z = origin.z + Math.min(4.3, Math.max(-4.3, localZ))
    const floor = origin.y + 0.4 + 1.62
    if (control.velocity.y > 1 && camera.position.y <= floor + 0.05) {
      vy = 7
      control.velocity.y = 0
      control.isJumping = true
    }
    vy -= 26 * dt
    camera.position.y += vy * dt
    if (camera.position.y <= floor) {
      camera.position.y = floor
      vy = 0
      control.isJumping = false
      control.velocity.y = 0
    }
    dropIn -= dt
    if (owned.dropper && dropIn <= 0) {
      dropIn = owned.belt ? 0.9 : 1.5
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), stone(owned.furnace ? '#c4a07a' : '#6e2824'))
      mesh.position.set(origin.x - 4.6, origin.y + 3, origin.z - 1.4)
      scene.add(mesh)
      drops.push({ mesh, x: -4.6, y: 3, age: 0 })
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const drop = drops[i]
      drop.age += dt
      if (drop.y > 0.95) drop.y -= 4.2 * dt
      else if (owned.belt) drop.x += 2.8 * dt
      drop.mesh.position.set(origin.x + drop.x, origin.y + drop.y, origin.z - 1.4)
      const reached = owned.belt && drop.x > 4.8
      const stale = !owned.belt && drop.age > 2.4
      if (reached || stale) {
        if (reached) arena.send({ type: 'gig', kind: 'drop' })
        scene.remove(drop.mesh)
        drops.splice(i, 1)
      }
    }
  }

  const stepObby = (dt: number) => {
    const prevY = camera.position.y
    const heldY = camera.position.y
    control.control.moveForward(control.velocity.x * dt * 1.15)
    control.control.moveRight(control.velocity.z * dt * 1.15)
    camera.position.y = heldY
    if (ride && control.velocity.y > 1) {
      vy = 11
      control.velocity.y = 0
      control.isJumping = true
      ride = null
    } else if (!ride) {
      control.velocity.y = 0
    }
    vy -= 26 * dt
    camera.position.y += vy * dt
    collideCourse(prevY)
  }

  const enter = (next: 'obby' | 'yard') => {
    if (control.ride || control.hold || control.room || control.swimming) {
      note('先下车、上岸，再进体验')
      return
    }
    seat()
    mode = next
    control.park = true
    control.velocity.set(0, 0, 0)
    control.isJumping = false
    vy = 0
    if (next === 'obby') {
      run += 1
      placeTail(run)
      animatePads()
      const start = pads[0]
      const at = worldOf(start)
      camera.position.set(at.x, at.y + start.h / 2 + 1.7, at.z)
      camera.lookAt(at.x, at.y + 1.4, at.z + 8)
      checkpoint = camera.position.clone()
      checkFloor = at.y + start.h / 2
      finished = false
      ride = start
      note('障碍塔。绿色台是记录点，掉下去会回去。末段间距每次不一样。')
    } else {
      const origin = yardOrigin()
      camera.position.set(origin.x, origin.y + 2.05, origin.z + 3.2)
      camera.lookAt(origin.x, origin.y + 1.4, origin.z - 2)
      note('小厂。走到红台买漏斗，青台买传送带，再买熔炉。南边按离开。')
    }
    if (button) {
      button.hidden = false
      button.textContent = '离开'
    }
  }

  const leave = (quiet = false) => {
    if (!mode) return
    mode = null
    control.park = false
    control.velocity.set(0, 0, 0)
    control.isJumping = false
    vy = 0
    ride = null
    const y = ground(plaza.x, plaza.z) + 2.4
    camera.position.set(plaza.x, y, plaza.z + 5)
    for (const drop of drops) scene.remove(drop.mesh)
    drops.splice(0, drops.length)
    if (!quiet) note('回到广场')
  }

  const nearestStand = () => {
    if (mode !== 'yard') return null
    const origin = yardOrigin()
    let best: Machine | null = null
    let dist = 1.7
    for (const stand of stands) {
      const sx = origin.x + stand.mesh.position.x
      const sz = origin.z + stand.mesh.position.z
      const gap = Math.hypot(camera.position.x - sx, camera.position.z - sz)
      if (gap < dist) {
        dist = gap
        best = stand.id
      }
    }
    return best
  }

  const press = () => {
    if (document.querySelector('.menu') && !document.querySelector('.menu')?.classList.contains('hidden')) return
    if (mode) {
      const stand = nearestStand()
      if (stand && !owned[stand]) {
        arena.send({ type: 'gig', kind: 'buy', item: stand })
        return
      }
      leave()
      return
    }
    const dx = camera.position.x - plaza.x
    const dz = camera.position.z - plaza.z
    if (Math.hypot(dx, dz + 2) < 8) enter('obby')
    else if (Math.hypot(dx - 18, dz - 1) < 8) enter('yard')
  }

  arena.handlers.onGig = item => {
    if (item !== 'dropper' && item !== 'belt' && item !== 'furnace') return
    owned[item] = true
    if (item === 'dropper') spout.visible = true
    if (item === 'belt') belt.visible = true
    if (item === 'furnace') furnace.visible = true
  }

  button?.addEventListener('click', () => press())
  window.addEventListener('keydown', event => {
    if ((event.key === 'u' || event.key === 'U') && !event.repeat) press()
  })

  return {
    update(dt: number) {
      const playing = !!document.querySelector('.menu')?.classList.contains('hidden')
      if (playing && !seated) {
        seat()
        seated = true
      }
      if (mode && fainted()) {
        leave(true)
        return
      }
      if (!playing) {
        if (button) button.hidden = true
        return
      }
      animatePads()
      if (mode === 'obby') stepObby(dt)
      else if (mode === 'yard') stepYard(dt)
      if (!button) return
      if (mode === 'yard') {
        const stand = nearestStand()
        if (stand && !owned[stand]) {
          const label = stand === 'dropper' ? '买漏斗 20' : stand === 'belt' ? '买带子 28' : '买熔炉 36'
          button.hidden = false
          button.textContent = label
          return
        }
        button.hidden = false
        button.textContent = '离开'
        return
      }
      if (mode === 'obby') {
        button.hidden = false
        button.textContent = '离开'
        return
      }
      const dx = camera.position.x - plaza.x
      const dz = camera.position.z - plaza.z
      const tower = Math.hypot(dx, dz + 2) < 8
      const shop = Math.hypot(dx - 18, dz - 1) < 8
      const pad = Math.hypot(dx + 16, dz - 2) < 8
      button.hidden = !(tower || shop)
      button.textContent = tower ? '进塔' : '进厂'
      if (pad && !hinted && !tower && !shop) {
        hinted = true
        note('搭建坪可以用「放」摆自己的方块')
      }
    },
    press
  }
}
