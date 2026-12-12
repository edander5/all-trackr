import assert from 'node:assert/strict'
import test from 'node:test'
import { progress, resume } from '../src/lib/intervals.ts'

const run = { start: 5000, work: 10, rest: 20, rounds: 10 }
test('preparation, boundaries, delayed ticks and final rest', () => {
  for (const [seconds, phase, completed] of [
    [0,'Get ready',0],[5,'Work',0],[15,'Rest',1],[35,'Work',1],
    [68,'Work',2],[304,'Rest',10],[305,'Complete',10],[600,'Complete',10],
  ]) {
    const p = progress(run, seconds * 1000)
    assert.deepEqual([p.phase, p.completed], [phase, completed])
  }
})
test('pause, restore and stop during partial work', () => {
  const paused = { ...run, paused: 38000 }
  assert.deepEqual(progress(paused, 90000), progress(resume(paused,90000),90000))
  assert.equal(progress({...paused, stopped:true},90000).completed,1)
})
