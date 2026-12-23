// Compares a year of runs with what Postgres itself works out, and lets pg_cron accept every schedule.
// Needs psql, and a scratch database with pg_cron: set PGHOST, PGUSER and so on.
import { execFileSync } from 'node:child_process'
import { nextRuns, schedule, toSql } from '../index.js'

const q = (sql) => execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-qAt'], { input: sql, maxBuffer: 1e9 }).toString().trim()
q('create extension if not exists pg_cron;')

const ZONES = ['Asia/Beirut', 'Europe/London', 'America/New_York', 'Asia/Dubai', 'Asia/Kolkata', 'Australia/Lord_Howe', 'Africa/Casablanca', 'Pacific/Auckland', 'Asia/Kathmandu', 'America/St_Johns', 'Pacific/Apia', 'UTC']
const now = Date.now()
let plans = 0
let runs = 0
let bad = 0
for (const zone of ZONES)
  for (const every of ['day', 'week', 'month'])
    for (const [hour, minute] of [[9, 0], [0, 30], [23, 45], [4, 15]]) {
      const plan = { every, step: 5, hour, minute, days: [1, 5], date: 1, zone }
      const s = schedule(plan, now)
      q(toSql(s, { kind: 'sql', job: 'local-time-test', target: 'local_time_test' }))
      const [minutes, hours, dom, , dow] = s.cron.split(' ')
      // every GMT time the schedule matches, then the guard as Postgres reads it
      const got = q(`select extract(epoch from t)::bigint
        from unnest(array[${minutes}]) m,
          generate_series(date_trunc('hour', now() at time zone 'UTC'), (now() at time zone 'UTC') + interval '360 days', '1 hour') x,
          lateral (select (x + m * interval '1 minute') at time zone 'UTC' as t) y
        where t > to_timestamp(${now / 1000})
          and extract(hour from t at time zone 'UTC') in (${hours})
          ${dom === '*' ? '' : `and extract(day from t at time zone 'UTC') = ${dom}`}
          ${dow === '*' ? '' : `and extract(dow from t at time zone 'UTC') in (${dow})`}
          and (${(s.guard ?? 'true').replaceAll('now()', 't')})
        order by 1`).split('\n').map(Number)
      const want = nextRuns(plan, now, 400).map((t) => t / 1000).slice(0, got.length)
      const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
      const late = q(`select count(*) from unnest(array[${got}]) e where to_char(to_timestamp(e) at time zone '${zone}', 'HH24:MI') <> '${time}'`)
      plans++
      runs += got.length
      if (String(got) !== String(want) || late !== '0' || (every === 'day' && got.length < 358)) {
        bad++
        console.error('mismatch', zone, every, time, s.cron)
      }
    }
q("select cron.unschedule('local-time-test')")
console.log(`${plans} schedules, ${runs} runs, ${bad} mismatches`)
process.exit(bad ? 1 : 0)
