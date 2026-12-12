import { distance, lie } from './course.js'

// Resistance expressed as the grade that balances a moving ball. With the
// ball at rest, grass can hold it on a slightly steeper slope.
const resistance = { Green: 0.115, Tee: 0.21, Fairway: 0.21, Rough: 0.6, Bunker: 1.22 }
export const puttRange = (yards, surface) =>
  (yards * resistance.Green) / (resistance[surface] ?? resistance.Green)
export function strikesTree(hole, origin, point) {
  return hole.trees.some((tree) => distance(point, tree) < 1.45 && distance(origin, tree) > 2)
}
const gravity = 7.3 // rolling sphere, yards/s²
const dt = 1 / 90
const hopTicks = 30
export const puttYards = (yards, rise) => Math.max(0.35 * yards, yards + rise / resistance.Green)

// Use the same central differences for the green read and the simulation.
export function gradient(height, x, z) {
  const r = 0.22
  return {
    x: (height(x + r, z) - height(x - r, z)) / (2 * r),
    z: (height(x, z + r) - height(x, z - r)) / (2 * r),
  }
}

// Retained horizontal energy after the first impact. Incidence is relative
// to the landing face, so hitting an upslope buries a ball more deeply.
function impact(surface, air, grade, reach) {
  const descent = (4 * air.peak * (2 * air.travel - 1)) / Math.max(0.01, 0.91 * reach)
  const steep = Math.min(1, Math.max(0, (descent + grade - 0.73) / 0.56))
  if (surface === 'Bunker') return 0.012 + 0.88 * (1 - steep) ** 2
  if (surface === 'Rough') return 0.58 - 0.34 * steep
  if (surface === 'Green') return 0.88 - 0.37 * steep
  return 1 - 0.28 * steep
}

export function traceRoll(hole, terrain, origin, from, direction, reach, air, spin = 'none') {
  const surface = lie(hole, from, terrain.edge)
  if (surface === 'Water') return { to: from, penalty: true }
  const start = gradient(terrain.height, from.x, from.z)
  const grade = start.x * direction.x + start.z * direction.z
  const energy = air
    ? reach * 0.09 * resistance.Fairway * impact(surface, air, grade, reach)
    : reach * resistance.Green
  const launch = Math.sqrt(2 * gravity * energy)
  // The first hop still advances. Short grass grips on the next contact,
  // while a soft landing in sand or deep grass absorbs the rotation.
  const grips = (lie) => lie === 'Fairway' || lie === 'Green' || lie === 'Tee'
  const check = air && spin !== 'none' && grips(surface)
  const forward = check ? launch * 0.48 : launch
  let vx = forward * direction.x,
    vz = forward * direction.z
  let p = from,
    material = surface
  // Store every third tick. LAN spectators sample the same curve and clock
  // as the player, including rolls that slow, reverse, or cross a fringe.
  const path = [p]
  let closest
  function finish(to, step, flags = {}) {
    if (step % 3) path.push(to)
    else path[path.length - 1] = to
    return {
      to,
      path,
      hopSamples: check && step > hopTicks ? hopTicks / 3 : 0,
      seconds: step * dt,
      closest,
      direction: { x: vx / Math.max(0.001, Math.hypot(vx, vz)), z: vz / Math.max(0.001, Math.hypot(vx, vz)) },
      ...flags,
    }
  }
  for (let tick = 1; tick <= 1350; tick++) {
    if (check && tick === hopTicks + 1 && grips(material)) {
      const loft = Math.min(1, air.peak / Math.max(0.01, reach * 0.32))
      const bite = (material === 'Green' ? 0.65 : 0.48) * loft
      const speed = spin === 'stop' ? 0 : -launch * bite
      // Preserve sidehill drift while checking the forward component.
      const change = speed - (vx * direction.x + vz * direction.z)
      vx += change * direction.x
      vz += change * direction.z
    }
    const slope = gradient(terrain.height, p.x, p.z)
    const grade = Math.hypot(slope.x, slope.z)
    const g = gravity / (1 + grade * grade)
    const speed = Math.hypot(vx, vz)
    let drag = resistance[material]
    // Long grass catches a ball running down a bank. Use the grade along
    // its path so cross-slope rolls and uphill recoveries keep their pace.
    if (material === 'Rough' && speed > 0) {
      const downhill = -(slope.x * vx + slope.z * vz) / speed
      drag += Math.min(0.15, 0.4 * Math.max(0, downhill - resistance.Fairway))
    }
    let u = vx - g * slope.x * dt,
      v = vz - g * slope.z * dt
    const accelerated = Math.hypot(u, v)
    // Fast downhill runs shed energy to turf as well as rolling resistance.
    const loss = g * drag + 0.055 * Math.max(0, accelerated ** 2 - 64)
    const factor = Math.max(0, 1 - (loss * dt) / Math.max(accelerated, 1e-9))
    u *= factor
    v *= factor
    const next = { x: p.x + (vx + u) * dt * 0.5, z: p.z + (vz + v) * dt * 0.5 }
    vx = u
    vz = v
    const gap = distance(next, hole.pin)
    if (!closest || gap < closest.gap) closest = { gap, seconds: tick * dt }
    // A firm ball must catch more of the cup. Very fast rolls skip over it.
    if (gap < 0.215 - 0.031 * speed * speed && speed < 1.9)
      return finish({ ...hole.pin }, tick, { sunk: true })
    material = lie(hole, next, terrain.edge)
    if (material === 'Water') return finish(next, tick, { penalty: true, rim: p })
    if (strikesTree(hole, origin, next)) return finish(next, tick, { tree: true })
    if (Math.hypot(vx, vz) < 0.035 && grade < drag * 1.24) return finish(next, tick)
    p = next
    if (tick % 3 === 0) path.push(p)
  }
  return finish(p, 1350)
}
