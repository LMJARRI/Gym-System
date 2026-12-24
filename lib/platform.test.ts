import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterGyms, monthlyFees, type PlatformGymRow } from './platform.ts'

const gym = (over: Partial<PlatformGymRow>): PlatformGymRow => ({
  id: 'x', name: 'Gym', status: 'active', currency: 'ARS', created_at: '', plan_name: null, monthly_fee: null, fee_currency: 'ARS',
  paid_until: null, overdue: false, students: 0, owners: 1, owner_name: null, owner_email: null, memberships_active: 0,
  income_month: 0, last_access_on: null, ...over,
})

test('monthlyFees keeps currencies apart and skips suspended gyms', () => {
  const gyms = [
    gym({ monthly_fee: 100 }),
    gym({ monthly_fee: 50 }),
    gym({ monthly_fee: 20, fee_currency: 'USD' }),
    gym({ monthly_fee: 999, status: 'suspended' }),
    gym({}),
  ]
  assert.deepEqual(monthlyFees(gyms), [['ARS', 150], ['USD', 20]])
})

test('filterGyms searches name and owner without accents', () => {
  const gyms = [gym({ id: 'a', name: 'Titán' }), gym({ id: 'b', owner_name: 'José' }), gym({ id: 'c', owner_email: 'z@x.com' })]
  assert.deepEqual(filterGyms(gyms, 'titan', 'todos').map((g) => g.id), ['a'])
  assert.deepEqual(filterGyms(gyms, 'jose', 'todos').map((g) => g.id), ['b'])
  assert.deepEqual(filterGyms(gyms, ' Z@X ', 'todos').map((g) => g.id), ['c'])
})

test('filterGyms applies the status filters', () => {
  const gyms = [gym({ id: 'a', overdue: true }), gym({ id: 'b', status: 'suspended' }), gym({ id: 'c', owners: 0 })]
  assert.deepEqual(filterGyms(gyms, '', 'vencidos').map((g) => g.id), ['a'])
  assert.deepEqual(filterGyms(gyms, '', 'suspendidos').map((g) => g.id), ['b'])
  assert.deepEqual(filterGyms(gyms, '', 'sin_dueno').map((g) => g.id), ['c'])
  assert.equal(filterGyms(gyms, '', 'todos').length, 3)
})
