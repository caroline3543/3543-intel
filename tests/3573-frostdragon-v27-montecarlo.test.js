import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runMonteCarlo } from './3573-frostdragon-v27-montecarlo.mjs'

// A small, seeded run of the audit in tests/3573-frostdragon-v27-montecarlo.mjs. The full 300-trial run is
// recorded in docs/frostdragon-v27-montecarlo.json.
const report = runMonteCarlo({ trials: 20, seed: 7, datasets: [56, 180] })

test('Monte Carlo: no generated plan places a player twice or breaks team/leader consistency', () => {
  assert.deepEqual(report.invariantViolations, [])
})

test('Monte Carlo: suggested plans never exceed alliance capacity and never raise blocking errors', () => {
  for (const ds of [56, 180]) { assert.equal(report.datasets[ds].smart.overCapacityTrials, 0); assert.equal(report.datasets[ds].smart.noBlockingErrors, 1) }
})

test('Monte Carlo: suggestions beat the naive procedure at keeping the Capital led (paired, both datasets)', () => {
  for (const ds of [56, 180]) assert.ok(report.datasets[ds].pairedDifference.battleDayCapitalGap.mean < -0.05, `dataset ${ds}`)
})
