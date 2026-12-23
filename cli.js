#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { DAYS, nextRuns, schedule, toSql } from './index.js'

const USAGE = `pg-cron-local-time <HH:MM> <time zone> [options]

  --days mon,fri     only on these days
  --date 1           only on this day of the month
  --job <name>       name of the job          (default my-job)
  --call <function>  SQL function to run      (default my_function)
  --edge <function>  call a Supabase Edge Function instead

  pg-cron-local-time 09:00 Asia/Beirut --job morning-digest --call send_digest`

const fail = (why) => {
  console.error(`${why}\n\n${USAGE}`)
  process.exit(1)
}

let args
try {
  args = parseArgs({ allowPositionals: true, options: { days: { type: 'string' }, date: { type: 'string' }, job: { type: 'string' }, call: { type: 'string' }, edge: { type: 'string' }, help: { type: 'boolean', short: 'h' } } })
} catch (e) {
  fail(e.message)
}
const { values: o, positionals: [time, zone] } = args
if (o.help) {
  console.log(USAGE)
  process.exit()
}
if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time ?? '')) fail('Give a time as HH:MM, on a 24-hour clock.')
try {
  if (!zone) throw 0
  new Intl.DateTimeFormat('en', { timeZone: zone })
} catch {
  fail('Give a time zone by name, like Europe/London.')
}
if (o.days && o.date) fail('Use --days or --date, not both.')
if (o.job && !/^[a-z0-9_.-]+$/i.test(o.job)) fail('A job name can use letters, numbers, dots, dashes and underscores.')
const days = (o.days ?? '').split(',').filter(Boolean).map((d) => DAYS.findIndex((x) => x.toLowerCase() === d.trim().slice(0, 3).toLowerCase()) + 1)
if (days.includes(0)) fail('Days are mon, tue, wed, thu, fri, sat, sun.')
const date = Number(o.date ?? 1)
if (!Number.isInteger(date) || date < 1 || date > 31) fail('--date is a day of the month, 1 to 31.')

const [hour, minute] = time.split(':').map(Number)
const plan = { every: days.length ? 'week' : o.date ? 'month' : 'day', step: 1, hour, minute, days, date, zone }
const now = Date.now()
console.log(toSql(schedule(plan, now), { kind: o.edge ? 'edge' : 'sql', job: o.job ?? '', target: o.edge ?? o.call ?? '' }))
const show = new Intl.DateTimeFormat('en-GB', { timeZone: zone, dateStyle: 'full', timeStyle: 'short' })
console.log(`\n-- next runs, ${zone}`)
for (const t of nextRuns(plan, now, 3)) console.log(`--   ${show.format(t)}  (${new Date(t).toISOString().slice(11, 16)} GMT)`)
