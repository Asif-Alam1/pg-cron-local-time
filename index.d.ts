export type Every = 'minutes' | 'day' | 'week' | 'month';
export type Plan = {
    every: Every;
    step: number;
    hour: number;
    minute: number;
    days: number[];
    date: number;
    zone: string;
};
export type Schedule = {
    cron: string;
    hours: number[];
    minutes: number[];
    guard: string | null;
    why: 'clocks' | 'date' | null;
};
export declare const STEPS: number[];
export declare const DAYS: string[];
/** The wall clock in a zone at an instant. */
export declare function local(at: number, zone: string): {
    hour: number;
    minute: number;
    date: number;
    day: number;
    offset: number;
};
/** Every distance from GMT, in minutes, that a zone keeps in the year from `now`. Weekly looks, for Morocco's month of Ramadan. */
export declare function offsets(zone: string, now: number): number[];
export declare function schedule(p: Plan, now: number): Schedule;
/** The next times the work is really done, worked out from the schedule and its guard as Postgres would. */
export declare function nextRuns(p: Plan, now: number, count?: number): number[];
export type Work = {
    kind: 'sql' | 'edge';
    job: string;
    target: string;
};
/** Names go into SQL, so only what a job, a function or an Edge Function can be called gets through. */
export declare const clean: (s: string, fallback: string) => string;
export declare function toSql(s: Schedule, w: Work): string;
