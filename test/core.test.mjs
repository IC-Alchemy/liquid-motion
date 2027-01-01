import test from 'node:test'
import assert from 'node:assert/strict'
import { kf, spring, seg, hash, rot, apply, E } from '../src/math.mjs'
import { Scene, createView, pairShutter } from '../src/scene.mjs'
import { distance2d } from '../src/symbols.mjs'

const view = createView(1920, 1080)

test('keyframes hold their ends and meet their keys', () => {
  const keys = [[1, 0], [2, 10], [3, 4, E.lin]]
  assert.equal(kf(0, keys), 0)
  assert.equal(kf(2, keys), 10)
  assert.equal(kf(2.5, keys), 7)
  assert.equal(kf(9, keys), 4)
  assert.deepEqual(kf(1.5, [[1, [0, 0]], [2, [2, 4]]]), [1, 2])
})

test('a spring starts at 0 and settles at 1, and seg clamps', () => {
  assert.equal(spring(-1), 0)
  assert.ok(Math.abs(spring(5) - 1) < 1e-6)
  assert.equal(seg(5, 1, 2), 1)
})

test('hash repeats itself and stays between 0 and 1', () => {
  for (let i = 0; i < 200; i++) { const h = hash(i, 3); assert.equal(h, hash(i, 3)); assert.ok(h >= 0 && h < 1) }
})

test('yaw turns the front towards +x', () => {
  const [x, y, z] = apply(rot(Math.PI / 2), [0, 0, 1])
  assert.ok(Math.abs(x - 1) < 1e-9 && Math.abs(y) < 1e-9 && Math.abs(z) < 1e-9)
})

test('every format frames the stage and keeps 1080 design pixels on the short side', () => {
  for (const [w, h] of [[1920, 1080], [540, 960], [720, 720]]) { const v = createView(w, h); assert.equal(Math.min(v.VW, v.VH), 1080) }
  assert.ok(Math.abs(createView(1080, 1920).home - 20.4) < 1e-9)
})

test('the centre of the stage projects to the centre of the frame', () => {
  const s = new Scene(0, view).orbit({ yaw: 0.4, pitch: 0.2 }).finish()
  const [x, y] = s.project([0, 0, 0])
  assert.ok(Math.abs(x - 960) < 1e-6 && Math.abs(y - 540) < 1e-6)
})

test('only the six newest ripples are kept, and none from the future', () => {
  const s = new Scene(2, view)
  for (let i = 0; i < 9; i++) s.ripple(i, 0, 1 + i * 0.1)
  s.ripple(99, 0, 3)
  assert.deepEqual(s.finish().rip.map(r => r[0]), [8, 7, 6, 5, 4, 3])
})

test('the shutter pairs drops, holds what jumps or vanishes, and leaves out empty ones', () => {
  const A = new Scene(0, view), B = new Scene(0.01, view)
  A.drop([0, 0, 0], 1, [1, 1, 1]).drop([0, 0, 0], 0, [1, 1, 1]).drop([1, 0, 0], 1, [1, 1, 1]).drop([2, 0, 0], 1, [1, 1, 1])
  B.drop([0.1, 0, 0], 1, [1, 1, 1]).drop([0, 0, 0], 1, [1, 1, 1]).drop([9, 0, 0], 1, [1, 1, 1]).drop([2, 0, 0], 0, [1, 1, 1])
  const { prims, primsB } = pairShutter(A, B)
  assert.deepEqual(prims.map(p => p.a[0]), [0, 1, 2])
  assert.deepEqual(primsB.map(p => p.a[0]), [0.1, 1, 2])
})

test('a hard cut is not blurred', () => {
  const A = new Scene(0, view), B = new Scene(0.01, view)
  B.symbol('Drop')
  assert.equal(pairShutter(A, B).B, A)
})

test('the distance field measures to the nearest filled pixel', () => {
  const n = 9, g = new Float64Array(n * n).fill(1e12)
  g[4 * n + 4] = 0
  distance2d(g, n)
  assert.equal(g[4 * n + 7], 9)
  assert.equal(g[1], 25)
})
