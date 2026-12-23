import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { local, nextRuns, schedule, toSql } from '../index.js'

const JAN = Date.UTC(2026, 0, 10, 12)
const plan = (p) => ({ every: 'day', step: 15, hour: 9, minute: 0, days: [1], date: 1, zone: 'UTC', ...p })
const cli = fileURLToPath(new URL('../cli.js', import.meta.url))

test('clocks that hold still need no guard', () => {
  assert.deepEqual([schedule(plan({ zone: 'Asia/Dubai' }), JAN).cron, schedule(plan({ zone: 'Asia/Dubai' }), JAN).guard], ['0 5 * * *', null])
  assert.equal(schedule(plan({ zone: 'Asia/Dubai', every: 'week', hour: 1, days: [1, 7] }), JAN).cron, '0 21 * * 0,6')
})

test('clocks that change wake the job at both times', () => {
  assert.equal(schedule(plan({ zone: 'Asia/Beirut' }), JAN).cron, '0 6,7 * * *')
  assert.equal(schedule(plan({ zone: 'Australia/Lord_Howe' }), JAN).cron, '0,30 22 * * *')
})

test('one run a day at the asked time, all year', () => {
  for (const zone of ['Asia/Beirut', 'America/New_York', 'Africa/Casablanca', 'Asia/Kathmandu', 'Australia/Lord_Howe']) {
    const runs = nextRuns(plan({ zone, minute: 30 }), JAN, 365)
    assert.equal(runs.length, 365, zone)
    for (const t of runs) assert.deepEqual([local(t, zone).hour, local(t, zone).minute], [9, 30], zone)
  }
})

test('names cannot break out of the SQL', () => {
  const sql = toSql(schedule(plan({}), JAN), { kind: 'sql', job: "x'); drop table users; --", target: '$$ evil()' })
  assert.equal(sql, "select cron.schedule('x-drop-table-users', '0 9 * * *', $$\n  select evil();\n$$);")
})

test('the command prints SQL, and refuses what it cannot read', () => {
  assert.match(execFileSync('node', [cli, '09:00', 'Asia/Dubai', '--days', 'mon,fri', '--call', 'send_digest']).toString(), /'0 5 \* \* 1,5'[\s\S]*select send_digest\(\)/)
  for (const bad of [[], ['25:00', 'UTC'], ['09:00', 'Mars/Base'], ['09:00', 'UTC', '--days', 'someday'], ['09:00', 'UTC', '--date', '40']]) assert.equal(spawnSync('node', [cli, ...bad]).status, 1, bad.join(' '))
})
