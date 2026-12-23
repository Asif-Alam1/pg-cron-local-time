// A local time turned into a pg_cron job. pg_cron reads its schedule in GMT, so where the clocks change
// no single schedule stays at nine in the morning: the job is run at every GMT hour nine can be, and
// the SQL does its work only when the local clock agrees.
export const STEPS = [1, 5, 10, 15, 30, 60];
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; // ISO: 1 to 7
const DAY_MS = 864e5;
const mod = (n, m) => ((n % m) + m) % m;
const formats = new Map();
/** The wall clock in a zone at an instant. */
export function local(at, zone) {
    let f = formats.get(zone);
    if (!f)
        formats.set(zone, (f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })));
    const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, +x.value]));
    const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    return { hour: p.hour, minute: p.minute, date: p.day, day: mod(new Date(wall).getUTCDay() - 1, 7) + 1, offset: Math.round((wall - Math.floor(at / 6e4) * 6e4) / 6e4) };
}
/** Every distance from GMT, in minutes, that a zone keeps in the year from `now`. Weekly looks, for Morocco's month of Ramadan. */
export function offsets(zone, now) {
    const found = new Set();
    for (let i = 0; i < 53; i++)
        found.add(local(now + i * 7 * DAY_MS, zone).offset);
    return [...found].sort((a, b) => b - a);
}
export function schedule(p, now) {
    if (p.every === 'minutes')
        return { cron: p.step === 60 ? '0 * * * *' : p.step === 1 ? '* * * * *' : `*/${p.step} * * * *`, hours: [], minutes: [], guard: null, why: null };
    const all = offsets(p.zone, now);
    const utc = all.map((o) => p.hour * 60 + p.minute - o);
    const hours = [...new Set(utc.map((m) => Math.floor(mod(m, 1440) / 60)))].sort((a, b) => a - b);
    // more than one on Lord Howe Island, whose clocks change by half an hour
    const minutes = [...new Set(utc.map((m) => mod(m, 60)))].sort((a, b) => a - b);
    const shift = Math.floor(utc[0] / 1440); // the GMT day, against the local one
    const days = p.days.length ? [...p.days].sort() : [1];
    const clocks = all.length > 1;
    if (!clocks && !(p.every === 'month' && shift)) {
        const dow = p.every === 'week' ? days.map((d) => mod(d + shift, 7)).sort().join(',') : '*';
        return { cron: `${minutes[0]} ${hours[0]} ${p.every === 'month' ? p.date : '*'} * ${dow}`, hours, minutes, guard: null, why: null };
    }
    const here = `now() at time zone '${p.zone}'`;
    const guard = [
        clocks && `extract(hour from ${here}) = ${p.hour}`,
        minutes.length > 1 && `extract(minute from ${here}) = ${p.minute}`,
        p.every === 'week' && `extract(isodow from ${here}) in (${days.join(', ')})`,
        p.every === 'month' && `extract(day from ${here}) = ${p.date}`,
    ].filter(Boolean);
    return { cron: `${minutes.join(',')} ${hours.join(',')} * * *`, hours, minutes, guard: guard.join('\n  and '), why: clocks ? 'clocks' : 'date' };
}
/** The next times the work is really done, worked out from the schedule and its guard as Postgres would. */
export function nextRuns(p, now, count = 5) {
    const runs = [];
    if (p.every === 'minutes') {
        const step = p.step * 6e4;
        for (let t = Math.floor(now / step) * step + step; runs.length < count; t += step)
            runs.push(t);
        return runs;
    }
    const s = schedule(p, now);
    const midnight = Math.floor(now / DAY_MS) * DAY_MS;
    for (let d = 0; d < 400 && runs.length < count; d++)
        for (const m of s.hours.flatMap((h) => s.minutes.map((x) => h * 60 + x))) {
            const t = midnight + d * DAY_MS + m * 6e4;
            const l = local(t, p.zone);
            if (t <= now || l.hour !== p.hour || l.minute !== p.minute || runs.length >= count)
                continue;
            if (p.every === 'week' && !(p.days.length ? p.days : [1]).includes(l.day))
                continue;
            if (p.every === 'month' && l.date !== p.date)
                continue;
            runs.push(t);
        }
    return runs;
}
/** Names go into SQL, so only what a job, a function or an Edge Function can be called gets through. */
export const clean = (s, fallback) => s.trim().toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '') || fallback;
export function toSql(s, w) {
    const job = clean(w.job, 'my-job');
    const where = s.guard ? `\n  where ${s.guard}` : '';
    const call = w.kind === 'sql'
        ? `  select ${clean(w.target, 'my_function').replace(/-/g, '_')}()${where};`
        : `  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
      || '/functions/v1/${clean(w.target, 'my-function')}',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')
    ),
    body := '{}'::jsonb
  )${where};`;
    return `select cron.schedule('${job}', '${s.cron}', $$\n${call}\n$$);`;
}
