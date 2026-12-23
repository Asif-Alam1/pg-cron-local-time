# pg-cron-local-time

pg_cron keeps time in GMT unless the server is told otherwise. Schedule a job for nine in the morning in Beirut and it runs at nine in winter, then at ten from the day the clocks change.

This writes a schedule that stays at nine.

```console
$ npx github:Asif-Alam1/pg-cron-local-time 09:00 Asia/Beirut --job morning-digest --call send_digest
```

```sql
select cron.schedule('morning-digest', '0 6,7 * * *', $$
  select send_digest()
  where extract(hour from now() at time zone 'Asia/Beirut') = 9;
$$);
```

Nine in Beirut is 7:00 GMT in winter and 6:00 in summer. The job wakes at both, and the `where` lets it work only when the clock in Beirut says nine. Where the clocks never change, you get one plain schedule and no `where`.

Prefer a page to a terminal? [asifalam.dev/pg-cron-generator](https://asifalam.dev/pg-cron-generator) does the same thing and shows the next five runs.

## Do you need this?

Maybe not. Since version 1.5, pg_cron has a `cron.timezone` setting. If you can edit `postgresql.conf` and every job on the server belongs to one time zone, set it, restart Postgres and write your schedules in local time.

This is for the other cases: a hosted database where you can't change that setting, or jobs that belong to different time zones. It assumes `cron.timezone` is still GMT, the default. Run `show cron.timezone;` to check.

## Options

| | |
| --- | --- |
| `--days mon,fri` | only on these days |
| `--date 1` | only on this day of the month |
| `--job <name>` | name of the job |
| `--call <function>` | SQL function to run |
| `--edge <function>` | call a Supabase Edge Function instead, through pg_net and two Vault secrets named `project_url` and `secret_key` |

## From JavaScript

```js
import { nextRuns, schedule, toSql } from 'pg-cron-local-time'

const plan = { every: 'day', hour: 9, minute: 0, days: [], date: 1, step: 1, zone: 'Asia/Beirut' }
const s = schedule(plan, Date.now())

s.cron // '0 6,7 * * *'
toSql(s, { kind: 'sql', job: 'morning-digest', target: 'send_digest' })
nextRuns(plan, Date.now(), 5) // the next five times it really works, in milliseconds
```

Install it with `npm install github:Asif-Alam1/pg-cron-local-time`. No dependencies.

## Good to know

- A job set inside the hour that is skipped in spring misses that day, and one inside the hour that repeats in autumn can run twice. Pick a time outside it, or make the job safe to run twice.
- `cron.job_run_details` says `succeeded` for a run the `where` stopped. The SQL finished; it had nothing to do.
- The offsets come from the time zone rules for the year ahead. If a country changes its rules, generate the schedule again.

## How it is tested

`npm run test:postgres` builds 144 schedules across 12 time zones, asks a real Postgres which times each one would run in the next 360 days, and compares every one of them with the time that was asked for. It runs on every push.

It has already earned its keep: it caught Lord Howe Island, where the clocks move by half an hour instead of a whole one.

## Who made this

[Asif Alam](https://asifalam.dev), lead engineer in Beirut. It came out of writing [The cron job that said it succeeded](https://asifalam.dev/writing/supabase-cron-jobs-in-production), about scheduled jobs in production.

The long version, with the time zone names that give the wrong answer: [Nine in the morning, all year](https://asifalam.dev/writing/pg-cron-time-zones-and-daylight-saving).

MIT
