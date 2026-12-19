import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  adjustRestTimer, clearRestTimer, loadRestDuration, loadRestTimer, remainingRestSeconds,
  restPreferenceKey, restTimerKey, saveRestDuration, saveRestTimer, settleRestTimer, startRestTimer,
} from '../src/lib/rest-timer.ts'

const start = 1_000_000

function mockStorage() {
  const entries = new Map()
  globalThis.window = {
    localStorage: {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
      removeItem: (key) => entries.delete(key),
    },
  }
  return entries
}

test('uses a 90-second default and a new set uses the saved preset', () => {
  mockStorage()
  const first = startRestTimer(1, loadRestDuration(), start)
  saveRestTimer(first)
  assert.equal(remainingRestSeconds(first, start), 90)
  saveRestDuration(120)
  assert.deepEqual(loadRestTimer(1), first)
  assert.equal(remainingRestSeconds(first, start + 1_001), 89)
  const restarted = startRestTimer(1, loadRestDuration(), start + 10_000)
  saveRestTimer(restarted)
  assert.equal(remainingRestSeconds(loadRestTimer(1), start + 10_000), 120)
})

test('restores the original deadline and settles an expired timer at zero', () => {
  mockStorage()
  const timer = startRestTimer(2, 60, start)
  saveRestTimer(timer)
  const restored = loadRestTimer(2)
  assert.equal(remainingRestSeconds(restored, start + 59_999), 1)
  assert.equal(remainingRestSeconds(restored, start + 60_000), 0)
  const completed = settleRestTimer(restored, start + 120_000)
  assert.equal(completed.status, 'completed')
  assert.equal(completed.expiresAt, timer.expiresAt)
  assert.equal(adjustRestTimer(completed, 30, start + 120_000), completed)
})

test('adjusts the deadline, clamps at zero, and preserves the original duration', () => {
  const timer = startRestTimer(2, 90, start)
  const now = start + 80_000
  const longer = adjustRestTimer(timer, 30, now)
  assert.equal(remainingRestSeconds(longer, now), 40)
  assert.equal(longer.duration, 90)
  assert.equal(remainingRestSeconds(adjustRestTimer(longer, -15, now), now), 25)
  const shorter = adjustRestTimer(timer, -15, now)
  assert.equal(shorter.expiresAt, now)
  assert.equal(shorter.status, 'completed')
})

test('restores and clears only the matching workout timer', () => {
  mockStorage()
  const timer = startRestTimer(3, 90, start)
  saveRestTimer(timer)
  assert.equal(loadRestTimer(4), null)
  clearRestTimer(4)
  assert.deepEqual(loadRestTimer(3), timer)
  clearRestTimer(3)
  assert.equal(loadRestTimer(3), null)
})

test('ignores malformed storage values and handles unavailable storage', () => {
  const entries = mockStorage()
  entries.set(restPreferenceKey, '45')
  assert.equal(loadRestDuration(), 90)
  for (const raw of ['{', 'null', '{}', '{"workoutId":3,"expiresAt":9,"duration":90,"status":"wrong"}']) {
    entries.set(restTimerKey, raw)
    assert.equal(loadRestTimer(3), null)
  }
  Object.defineProperty(globalThis.window, 'localStorage', { get() { throw Error('Storage is blocked') } })
  assert.equal(loadRestDuration(), 90)
  assert.doesNotThrow(() => saveRestDuration(60))
  assert.doesNotThrow(() => saveRestTimer(startRestTimer(3, 60, start)))
  assert.equal(loadRestTimer(3), null)
})

test('keeps timers and preferences private across accounts in one browser', () => {
  const owner = 11
  const friend = 12
  const timer = startRestTimer(8, 120, 100)
  mockStorage()
  saveRestDuration(120, owner)
  saveRestTimer(timer, owner)
  assert.equal(loadRestDuration(friend), 90)
  assert.equal(loadRestTimer(8, friend), null)
  clearRestTimer(8, friend)
  assert.equal(loadRestDuration(owner), 120)
  assert.deepEqual(loadRestTimer(8, owner), timer)
  assert.equal(loadRestTimer(8), null)
})
