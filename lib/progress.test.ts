import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bestSession, changeText, describeSession, metricsFor, niceTicks, type ExerciseSession } from './progress.ts'

const s = (over: Partial<ExerciseSession>): ExerciseSession => ({
  at: '2026-12-01T12:00:00Z', sets: 3, top_weight: null, top_reps: null, max_reps: null, total_reps: null, volume: null, one_rm: null, duration_seconds: null, distance_m: null, ...over,
})

test('only offers measures with data', () => {
  assert.deepEqual(metricsFor([s({ top_weight: 40, max_reps: 10, total_reps: 30, volume: 1200, one_rm: 53 })]).map((m) => m.key), ['top_weight', 'max_reps', 'one_rm', 'volume'])
  assert.deepEqual(metricsFor([s({ max_reps: 8, total_reps: 20 })]).map((m) => m.key), ['max_reps', 'total_reps'])
  assert.deepEqual(metricsFor([s({ duration_seconds: 1200 })]).map((m) => m.key), ['duration'])
  assert.deepEqual(metricsFor([s({})]), [])
})

test('best session: weight first, then reps, earliest on a tie', () => {
  const list = [s({ at: 'a', top_weight: 40, top_reps: 12 }), s({ at: 'b', top_weight: 45, top_reps: 6 }), s({ at: 'c', top_weight: 45, top_reps: 8 }), s({ at: 'd', top_weight: 45, top_reps: 8 })]
  assert.equal(bestSession(list)?.at, 'c')
  assert.equal(bestSession([s({ at: 'a', max_reps: 6 }), s({ at: 'b', max_reps: 9 })])?.at, 'b')
  assert.equal(bestSession([]), undefined)
})

test('descriptions', () => {
  assert.equal(describeSession(s({ top_weight: 42.5, top_reps: 8 })), '42,5 kg × 8')
  assert.equal(describeSession(s({ top_weight: 40 })), '40 kg')
  assert.equal(describeSession(s({ duration_seconds: 1200, distance_m: 3000 })), '20 min · 3.000 m')
  assert.equal(changeText([{ t: 1, value: 40 }, { t: 2, value: 45 }], 'kg'), '+5 kg desde el primer registro')
  assert.equal(changeText([{ t: 1, value: 80 }, { t: 2, value: 77.5 }], 'kg'), '−2,5 kg desde el primer registro')
  assert.equal(changeText([{ t: 1, value: 40 }], 'kg'), null)
})

test('axis ticks cover the data with round steps', () => {
  for (const [min, max] of [[40, 62.5], [77.3, 78.1], [0, 5], [10, 10], [950, 4200], [0.5, 0.5]]) {
    const ticks = niceTicks(min, max)
    assert.ok(ticks[0] <= min && ticks[ticks.length - 1] >= max, `${min}-${max}: ${ticks}`)
    assert.ok(ticks.length >= 2 && ticks.length <= 7, `${min}-${max}: ${ticks}`)
    assert.ok(ticks[0] >= 0)
  }
})
