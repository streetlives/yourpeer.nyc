// Copyright (c) 2024 Streetlives, Inc.
//
// Use of this source code is governed by an MIT-style
// license that can be found in the LICENSE file or at
// https://opensource.org/licenses/MIT.

import { ScheduleData, YourPeerLegacyScheduleData } from "./common";

// Turns weekly service hours into short, scannable text, e.g.
// "Mon–Sat: 9 AM–5 PM. Closed Wednesdays.", and computes a Google-style
// "Open now · Closes at 5 PM" status. See yourpeer.nyc#201.
//
// Rows can also carry HSDS 3.0 recurrence (yourpeer.nyc#758): an ordinal
// BYDAY such as "2FR" (2nd Friday of the month), a valid_from/valid_to date
// range, and special hours: dated rows that close the service or give it
// other hours on those dates ("Closed December 25 (Christmas Day)").

const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

// "Open now" turns into "Closes soon" this many minutes before closing.
export const CLOSING_SOON_MINUTES = 60;

const TIME_ZONE = "America/New_York";

const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const WEEKDAY_ABBREVIATIONS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const BYDAY_CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

// How far ahead the open status looks for the next opening when a schedule
// has dates or monthly rules: long enough to get past a closed month.
const CALENDAR_LOOKAHEAD_DAYS = 62;
// How far ahead it follows hours open without a break to find when they
// close; open longer than that, it gives no closing time.
const CALENDAR_CLOSING_LIMIT_DAYS = 366;

const toWeekday = (weekday: number) => (weekday === 0 ? 7 : weekday);

// Rows that repeat every few weeks or months (HSDS interval above 1). They are
// counted from valid_from, and are described and laid out separately.
const repeatsEveryFew = (row: ScheduleData) => (row.interval ?? 1) > 1;

// The weeks of the month in an ordinal BYDAY for the row's weekday: [2] for
// "2FR", [1, 2] for "1FR,2FR", [-1] for "-1FR" (the last Friday). Empty when
// the row repeats every week.
function getOrdinals(row: ScheduleData, weekday = row.weekday): number[] {
  if (!row.byday || weekday == null) {
    return [];
  }
  const code = BYDAY_CODES[toWeekday(weekday) - 1];
  const ordinals: number[] = [];
  for (const part of row.byday.split(",")) {
    const match = part.trim().match(/^(-?[1-5])?([A-Z]{2})$/);
    const ordinal = match && match[1] ? parseInt(match[1], 10) : null;
    if (ordinal !== null && match![2] === code && !ordinals.includes(ordinal)) {
      ordinals.push(ordinal);
    }
  }
  return ordinals;
}

// Every row, with its weekday taken from the key it is grouped under.
const allRows = (schedule: YourPeerLegacyScheduleData): ScheduleData[] =>
  Object.entries(schedule || {}).flatMap(([weekday, rows]) =>
    (rows || []).map((row) => ({ ...row, weekday: parseInt(weekday, 10) })),
  );

// Minutes since the start of the opening day. `close` is always greater than
// `open`; overnight intervals have `close` > MINUTES_PER_DAY.
export interface Interval {
  open: number;
  close: number;
  // A note shown beside these hours: see getNotesBesideTimes.
  note?: string;
}

// weekday (1 = Monday ... 7 = Sunday) -> sorted, merged intervals.
export type NormalizedSchedule = Record<number, Interval[]>;

export interface OpenStatus {
  open: boolean;
  closingSoon: boolean;
  label: string;
}

function parseMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map((part) => parseInt(part, 10));
  return hours * 60 + (minutes || 0);
}

function toInterval(opensAt: string, closesAt: string): Interval {
  const open = parseMinutes(opensAt);
  let close = parseMinutes(closesAt);
  // "23:59" and "00:00" closing times both mean midnight.
  if (closesAt.startsWith("23:59") || close === 0) {
    close = MINUTES_PER_DAY;
  }
  if (close <= open) {
    close += MINUTES_PER_DAY;
  }
  return { open, close };
}

// Open rows' notes that are for only part of a day's hours, e.g. "Seniors" on
// 9–10 AM when 10 AM–2 PM is for everyone. These are shown beside their times
// wherever they appear; getScheduleNotes lists the rest.
function getNotesBesideTimes(rows: ScheduleData[]): Set<string> {
  const notesByDay = new Map<number, Set<string>>();
  rows
    .filter((row) => !row.closed && row.opens_at && row.closes_at)
    .forEach((row) => {
      const day = toWeekday(row.weekday!);
      const notes = notesByDay.get(day) || new Set<string>();
      notesByDay.set(day, notes.add(row.description?.trim() || ""));
    });
  return new Set(
    Array.from(notesByDay.values())
      .filter((notes) => notes.size > 1)
      .flatMap((notes) => Array.from(notes))
      .filter(Boolean),
  );
}

// The row's hours, with its note if that's one to show beside them.
function rowInterval(row: ScheduleData, notesBeside: Set<string>): Interval {
  const interval = toInterval(row.opens_at, row.closes_at);
  const note = row.description?.trim();
  return note && notesBeside.has(note) ? { ...interval, note } : interval;
}

// Joins hours that meet or overlap, unless their notes differ.
function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort(
    (a, b) => a.open - b.open || a.close - b.close,
  );
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.open <= last.close && interval.note === last.note) {
      last.close = Math.max(last.close, interval.close);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

export function normalizeSchedule(
  schedule: YourPeerLegacyScheduleData,
  notesBeside: Set<string> = new Set(),
): NormalizedSchedule {
  const byDay: Record<number, Interval[]> = {};
  Object.entries(schedule || {}).forEach(([weekday, hours]) => {
    // The API sends 1 = Monday ... 7 = Sunday. Accept JavaScript's 0 for
    // Sunday too, as the API's own getDayOfWeekIntegerFromDate does.
    const parsed = parseInt(weekday, 10);
    const day = parsed === 0 ? 7 : parsed;
    if (!(day >= 1 && day <= 7)) {
      return;
    }
    const intervals = (hours || [])
      .filter(
        (hour) =>
          !hour.closed &&
          hour.opens_at &&
          hour.closes_at &&
          getOrdinals(hour, day).length === 0 &&
          !repeatsEveryFew(hour),
      )
      .map((hour) => rowInterval(hour, notesBeside));
    byDay[day] = [...(byDay[day] || []), ...intervals];
  });

  const normalized: NormalizedSchedule = {};
  Object.entries(byDay).forEach(([day, intervals]) => {
    if (intervals.length) {
      normalized[parseInt(day, 10)] = mergeIntervals(intervals);
    }
  });
  joinOvernightIntervals(normalized);
  return normalized;
}

// Overnight hours are usually entered as two rows split at midnight, e.g.
// Monday 21:00–23:59 and Tuesday 00:00–06:00. Join a day's last interval with
// the next morning's hours when they meet or overlap, so they read
// "9 PM–6 AM (next day)". Days open all day, and hours whose notes differ, are
// left as they are.
function joinOvernightIntervals(normalized: NormalizedSchedule) {
  for (let day = 1; day <= 7; day++) {
    const intervals = normalized[day];
    const last = intervals?.[intervals.length - 1];
    if (!last || last.open === 0 || last.close < MINUTES_PER_DAY) {
      continue;
    }
    const nextDay = (day % 7) + 1;
    const morning = normalized[nextDay] || [];
    while (
      morning.length &&
      morning[0].close < MINUTES_PER_DAY &&
      morning[0].open <= last.close - MINUTES_PER_DAY &&
      morning[0].note === last.note
    ) {
      const joined = morning.shift()!;
      last.close = Math.max(last.close, joined.close + MINUTES_PER_DAY);
    }
    if (normalized[nextDay] && !morning.length) {
      delete normalized[nextDay];
    }
  }
}

export function isOpen24_7(normalized: NormalizedSchedule): boolean {
  return WEEKDAY_NAMES.every((_, index) =>
    (normalized[index + 1] || []).some(
      ({ open, close }) => open === 0 && close >= MINUTES_PER_DAY,
    ),
  );
}

// Whether to say just "24/7", which would leave out notes beside times.
const readsAs24_7 = (normalized: NormalizedSchedule) =>
  isOpen24_7(normalized) &&
  !Object.values(normalized).some((day) => day.some(({ note }) => note));

export function formatTime(minutes: number): string {
  const minuteOfDay = minutes % MINUTES_PER_DAY;
  if (minuteOfDay === 0) {
    return "midnight";
  }
  const hours24 = Math.floor(minuteOfDay / 60);
  const mins = minuteOfDay % 60;
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const suffix = hours24 < 12 ? "AM" : "PM";
  return `${hours12}${mins ? `:${String(mins).padStart(2, "0")}` : ""} ${suffix}`;
}

const meridiem = (minutes: number) =>
  minutes % MINUTES_PER_DAY < 12 * 60 ? "AM" : "PM";

// "9 AM–5 PM", "2–5:30 PM" (AM/PM left off the start when it matches the
// end), "9 PM–6 AM (next day)", or "24 hours".
function formatInterval({ open, close }: Interval): string {
  if (open === 0 && close === MINUTES_PER_DAY) {
    return "24 hours";
  }
  const start = formatTime(open);
  const end = formatTime(close);
  const isMidnight = (minutes: number) => minutes % MINUTES_PER_DAY === 0;
  const shortStart =
    close <= MINUTES_PER_DAY &&
    !isMidnight(open) &&
    !isMidnight(close) &&
    meridiem(open) === meridiem(close)
      ? start.replace(/ (AM|PM)$/, "")
      : start;
  const range = `${shortStart}–${end}`;
  return close > MINUTES_PER_DAY ? `${range} (next day)` : range;
}

// "9–10 AM (Seniors)", or just the hours when they have no note.
const formatIntervalWithNote = (interval: Interval) =>
  `${formatInterval(interval)}${interval.note ? ` (${interval.note})` : ""}`;

// "A", "A and B", "A, B, and C" (with the Oxford comma).
function joinWithAnd(items: string[]): string {
  if (items.length <= 2) {
    return items.join(" and ");
  }
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function plural(weekday: number): string {
  return `${WEEKDAY_NAMES[weekday - 1]}s`;
}

const nextDay = (day: number) => (day % 7) + 1;
const previousDay = (day: number) => ((day + 5) % 7) + 1;

// Consecutive runs of days, wrapping from Sunday back to Monday, as
// [start, end] pairs sorted by start day.
function dayRuns(days: number[]): [number, number][] {
  const set = new Set(days);
  return days
    .filter((day) => !set.has(previousDay(day)))
    .sort((a, b) => a - b)
    .map((start) => {
      let end = start;
      while (set.has(nextDay(end)) && nextDay(end) !== start) {
        end = nextDay(end);
      }
      return [start, end];
    });
}

const runLength = ([start, end]: [number, number]) =>
  ((end - start + 7) % 7) + 1;

const dayRange = (start: number, end: number) =>
  `${WEEKDAY_ABBREVIATIONS[start - 1]}–${WEEKDAY_ABBREVIATIONS[end - 1]}`;

// The day label for a group, plus a weekday the label spans but the service
// is closed on ("Mon–Sat" + Wednesday). `openDays` holds every day with any
// hours, so a day with different hours is never reported as closed.
function formatDays(
  days: number[],
  openDays: Set<number>,
): { label: string; closedDay: number | null } {
  if (days.length === 7) {
    return { label: "Daily", closedDay: null };
  }

  const missing = [1, 2, 3, 4, 5, 6, 7].filter((day) => !days.includes(day));
  if (days.length === 6) {
    if (missing[0] === 7) return { label: "Mon–Sat", closedDay: null };
    if (missing[0] === 1) return { label: "Tue–Sun", closedDay: null };
    if (!openDays.has(missing[0])) {
      return { label: "Daily", closedDay: missing[0] };
    }
  }

  const runs = dayRuns(days);

  // "Mon–Sat" + closed Wednesdays: two runs split by a single closed day that
  // together span at least five days without wrapping past Sunday.
  if (runs.length === 2) {
    const [[firstStart, firstEnd], [secondStart, secondEnd]] = runs;
    if (
      firstStart <= firstEnd &&
      secondStart <= secondEnd &&
      secondStart - firstEnd === 2 &&
      secondEnd - firstStart + 1 >= 5 &&
      !openDays.has(firstEnd + 1)
    ) {
      return {
        label: dayRange(firstStart, secondEnd),
        closedDay: firstEnd + 1,
      };
    }
  }

  const parts = runs.flatMap((run) => {
    const [start, end] = run;
    if (runLength(run) >= 3) {
      return [dayRange(start, end)];
    }
    return start === end
      ? [WEEKDAY_ABBREVIATIONS[start - 1]]
      : [WEEKDAY_ABBREVIATIONS[start - 1], WEEKDAY_ABBREVIATIONS[end - 1]];
  });
  return { label: joinWithAnd(parts), closedDay: null };
}

function intervalsKey(intervals: Interval[]): string {
  return JSON.stringify(
    intervals.map(({ open, close, note }) => [open, close, note]),
  );
}

// "Mon–Sat: 9 AM–5 PM" phrases for the rows that repeat every week, plus a
// "Closed Wednesdays" note.
function formatWeekly(normalized: NormalizedSchedule): {
  phrases: string[];
  notes: string[];
} {
  const days = Object.keys(normalized).map((day) => parseInt(day, 10));
  if (!days.length) {
    return { phrases: [], notes: [] };
  }
  if (readsAs24_7(normalized)) {
    return { phrases: ["Open 24/7"], notes: [] };
  }

  // Days that share the exact same list of hours are described together.
  const groups = new Map<string, number[]>();
  days.forEach((day) => {
    const key = intervalsKey(normalized[day]);
    groups.set(key, [...(groups.get(key) || []), day]);
  });

  const openDays = new Set(days);
  const closedDays: number[] = [];
  const phrases = Array.from(groups.values())
    .map((groupDays) => {
      const { label, closedDay } = formatDays(groupDays, openDays);
      if (closedDay) {
        closedDays.push(closedDay);
      }
      return {
        // Groups read in weekly order; "Daily" leads.
        sortKey: groupDays.length >= 6 ? 0 : dayRuns(groupDays)[0][0],
        text: `${label}: ${joinWithAnd(normalized[groupDays[0]].map(formatIntervalWithNote))}`,
      };
    })
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(({ text }) => text);

  const notes = closedDays.length
    ? [`Closed ${joinWithAnd(closedDays.sort((a, b) => a - b).map(plural))}`]
    : [];
  return { phrases, notes };
}

const ORDINAL_WORDS: Record<number, string> = {
  1: "1st",
  2: "2nd",
  3: "3rd",
  4: "4th",
  5: "5th",
  [-1]: "last",
};

const WEEK_WORDS: Record<number, string> = {
  1: "first",
  2: "second",
  3: "third",
  4: "fourth",
  5: "fifth",
  [-1]: "last",
};

// "last" reads after the numbered ordinals.
const ordinalSortKey = (n: number) => (n < 0 ? 100 - n : n);

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

// Monthly rows, grouped by ordinal. One weekday reads "2nd Friday of the
// month: 9 AM–5 PM". Several weekdays with the same ordinal cover a week of
// the month (1MO…1SU are the 1st–7th), so they read "First week of the
// month: Mon–Sat 24 hours, Sun 11 AM–12 PM" instead of one phrase per day.
function formatMonthly(
  rows: ScheduleData[],
  notesBeside: Set<string>,
): string[] {
  const byOrdinal = new Map<number, YourPeerLegacyScheduleData>();
  rows.forEach((row) => {
    if (row.closed || !row.opens_at || !row.closes_at) {
      return;
    }
    getOrdinals(row).forEach((ordinal) => {
      const schedule = byOrdinal.get(ordinal) || {};
      const weekday = toWeekday(row.weekday!);
      // Without byday, normalizeSchedule treats the row as a weekly one.
      schedule[weekday] = [
        ...(schedule[weekday] || []),
        { ...row, byday: null },
      ];
      byOrdinal.set(ordinal, schedule);
    });
  });

  // Ordinals that describe the same days and hours are joined:
  // "1st and 3rd Saturday", "First and third week".
  const groups = new Map<
    string,
    { singleDay: number | null; body: string; ordinals: number[] }
  >();
  byOrdinal.forEach((schedule, ordinal) => {
    const normalized = normalizeSchedule(schedule, notesBeside);
    const days = Object.keys(normalized).map((day) => parseInt(day, 10));
    if (!days.length) return;

    let singleDay: number | null = null;
    let body: string;
    if (days.length === 1) {
      singleDay = days[0];
      body = joinWithAnd(normalized[singleDay].map(formatIntervalWithNote));
    } else if (readsAs24_7(normalized)) {
      body = "open 24 hours every day";
    } else {
      const { phrases, notes } = formatWeekly(normalized);
      body = [
        ...phrases.map((phrase) => phrase.replace(": ", " ")),
        ...notes.map((note) => note.toLowerCase()),
      ].join(", ");
    }

    const key = `${singleDay}|${body}`;
    const group = groups.get(key) || { singleDay, body, ordinals: [] };
    group.ordinals.push(ordinal);
    groups.set(key, group);
  });

  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      ordinals: group.ordinals.sort(
        (a, b) => ordinalSortKey(a) - ordinalSortKey(b),
      ),
    }))
    .sort(
      (a, b) =>
        ordinalSortKey(a.ordinals[0]) - ordinalSortKey(b.ordinals[0]) ||
        (a.singleDay || 0) - (b.singleDay || 0),
    )
    .map(({ singleDay, body, ordinals }) =>
      singleDay
        ? capitalize(
            `${joinWithAnd(ordinals.map((n) => ORDINAL_WORDS[n]))} ${WEEKDAY_NAMES[singleDay - 1]}${ordinals.length > 1 ? "s" : ""} of the month: ${body}`,
          )
        : capitalize(
            `${joinWithAnd(ordinals.map((n) => WEEK_WORDS[n]))} week${ordinals.length > 1 ? "s" : ""} of the month: ${body}`,
          ),
    );
}

// "Every other", "every 3rd": interval 2 and up.
function everyNth(interval: number): string {
  if (interval === 2) return "every other";
  const tens = interval % 100;
  const suffix =
    tens >= 11 && tens <= 13
      ? "th"
      : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[
          interval % 10
        ] || "th";
  return `every ${interval}${suffix}`;
}

// Rows that repeat every few weeks or months: "Every other week: Fri 9 AM–5
// PM", "2nd Friday of every 3rd month: 9 AM–5 PM", "Every other month: Mon
// 10 AM–2 PM".
function formatEveryFew(
  rows: ScheduleData[],
  notesBeside: Set<string>,
): string[] {
  const groups = new Map<string, ScheduleData[]>();
  rows.forEach((row) => {
    if (row.closed || !row.opens_at || !row.closes_at) return;
    const key = `${row.freq === "MONTHLY" ? "month" : "week"}|${row.interval}`;
    groups.set(key, [...(groups.get(key) || []), { ...row, interval: null }]);
  });
  return Array.from(groups).flatMap(([key, group]) => {
    const [unit, interval] = key.split("|");
    const every = everyNth(parseInt(interval, 10));
    const ordinal = group.filter((row) => getOrdinals(row).length > 0);
    const plain: YourPeerLegacyScheduleData = {};
    group
      .filter((row) => getOrdinals(row).length === 0)
      .forEach((row) => {
        const weekday = toWeekday(row.weekday!);
        plain[weekday] = [...(plain[weekday] || []), row];
      });
    return [
      ...formatWeekly(normalizeSchedule(plain, notesBeside)).phrases.map(
        (phrase) =>
          `${capitalize(every)} ${unit}: ${phrase.replace(": ", " ")}`,
      ),
      ...formatMonthly(ordinal, notesBeside).map((phrase) =>
        phrase.replace("of the month", `of ${every} month`),
      ),
    ];
  });
}

function parseDate(date: string): Date {
  const [year, month, day] = date
    .slice(0, 10)
    .split("-")
    .map((part) => parseInt(part, 10));
  return new Date(Date.UTC(year, month - 1, day));
}

function formatDate(date: string, withYear: boolean): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(parseDate(date));
}

// "Runs from March 27 to July 27, 2026", when every open row shares a range.
function formatValidRange(rows: ScheduleData[]): string | null {
  const ranges = new Set(
    rows
      .filter(({ closed }) => !closed)
      .map(
        ({ valid_from, valid_to }) => `${valid_from || ""}|${valid_to || ""}`,
      ),
  );
  if (ranges.size !== 1) {
    return null;
  }
  const [from, to] = Array.from(ranges)[0].split("|");
  if (from && to) {
    const sameYear = from.slice(0, 4) === to.slice(0, 4);
    return `Runs from ${formatDate(from, !sameYear)} to ${formatDate(to, true)}`;
  }
  if (from) return `Runs from ${formatDate(from, true)}`;
  if (to) return `Runs until ${formatDate(to, true)}`;
  return null;
}

const isWholeMonth = (from: string, to: string) => {
  const start = parseDate(from);
  const end = parseDate(to);
  const lastDay = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  );
  return start.getUTCDate() === 1 && end.getTime() === lastDay.getTime();
};

// Special hours: "Closed in December", "Closed December 25 (Christmas Day)
// and January 1", "December 31 (New Year's Eve): 10 AM–2 PM".
function formatSpecialHours(specialHours: ScheduleData[]): string[] {
  const months: string[] = [];
  const closedDates: string[] = [];
  const openDates = new Map<string, Interval[]>();
  specialHours.forEach((row) => {
    const { valid_from: from, description } = row;
    const to = row.valid_to || from;
    if (!from || !to) return;
    const label = description ? ` (${description})` : "";

    if (row.closed && isWholeMonth(from, to)) {
      const month = new Intl.DateTimeFormat("en-US", {
        timeZone: "UTC",
        month: "long",
      }).format(parseDate(from));
      if (!months.includes(month)) months.push(month);
      return;
    }
    const dates =
      from === to
        ? formatDate(from, false)
        : `${formatDate(from, false)} to ${formatDate(to, false)}`;
    if (row.closed || !row.opens_at || !row.closes_at) {
      closedDates.push(`${dates}${label}`);
    } else {
      // Several time ranges on the same dates make one phrase.
      const key = `${dates}${label}`;
      openDates.set(key, [
        ...(openDates.get(key) || []),
        toInterval(row.opens_at, row.closes_at),
      ]);
    }
  });
  return [
    ...(months.length ? [`Closed in ${joinWithAnd(months)}`] : []),
    ...(closedDates.length ? [`Closed ${joinWithAnd(closedDates)}`] : []),
    ...Array.from(
      openDates,
      ([dates, intervals]) =>
        `Except ${dates}: Open ${joinWithAnd(mergeIntervals(intervals).map(formatInterval))}`,
    ),
  ];
}

// One line for each part of the schedule, in order: the weekly hours, hours on
// some weeks of the month or every few weeks, then notes, closures and special
// hours. Lines are separated by "\n".
export function formatSchedule(
  schedule: YourPeerLegacyScheduleData,
  specialHours: ScheduleData[] = [],
): string | null {
  const rows = allRows(schedule);
  const notesBeside = getNotesBesideTimes(rows);
  const weekly = formatWeekly(normalizeSchedule(schedule, notesBeside));
  const phrases = [
    ...weekly.phrases,
    ...formatMonthly(
      rows.filter((row) => !repeatsEveryFew(row)),
      notesBeside,
    ),
    ...formatEveryFew(rows.filter(repeatsEveryFew), notesBeside),
  ];
  if (!phrases.length) {
    // Only dated hours, e.g. a one-time event: "Open November 14: 10 AM–2 PM."
    const special = formatSpecialHours(specialHours).map((text) =>
      text.replace(/^Except (.*): Open /, "Open $1: "),
    );
    return special.length ? special.join("\n") : null;
  }

  const validRange = formatValidRange(rows);
  const notes = [
    ...weekly.notes,
    ...(validRange ? [validRange] : []),
    ...formatSpecialHours(specialHours),
  ];
  return [...phrases, ...notes].join("\n");
}

// Notes the street team wrote on time ranges (HSDS schedule.description),
// e.g. "Please come no later than 5 PM. Consider lining up early." A note
// that applies to only some open days is labelled with them: "Fri: …". Notes
// for part of a day's hours are left out: formatSchedule has them beside the
// times.
export function getScheduleNotes(
  schedule: YourPeerLegacyScheduleData,
): string[] {
  const rows = allRows(schedule).filter(
    (row) => !row.closed && row.opens_at && row.closes_at,
  );
  const notesBeside = getNotesBesideTimes(rows);
  const openDays = new Set(rows.map((row) => toWeekday(row.weekday!)));
  const daysByNote = new Map<string, Set<number>>();
  rows.forEach((row) => {
    const note = row.description?.trim();
    if (!note || notesBeside.has(note)) return;
    const days = daysByNote.get(note) || new Set<number>();
    days.add(toWeekday(row.weekday!));
    daysByNote.set(note, days);
  });

  return Array.from(daysByNote.entries()).map(([note, days]) =>
    days.size === openDays.size
      ? note
      : `${formatDays(Array.from(days), openDays).label}: ${note}`,
  );
}

// Minutes since Monday 00:00 in New York for the given instant.
function minutesIntoWeek(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "long",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) =>
    parts.find((p) => p.type === type)?.value || "";
  const weekday = WEEKDAY_NAMES.indexOf(part("weekday")) + 1;
  const hours = parseInt(part("hour"), 10) % 24;
  const minutes = parseInt(part("minute"), 10);
  return (weekday - 1) * MINUTES_PER_DAY + hours * 60 + minutes;
}

function describeDay(target: number, now: number): string {
  const dayDifference =
    Math.floor(target / MINUTES_PER_DAY) - Math.floor(now / MINUTES_PER_DAY);
  if (dayDifference === 0) return "";
  if (dayDifference === 1) return " tomorrow";
  const weekday = ((Math.floor(target / MINUTES_PER_DAY) % 7) + 7) % 7; // 0 = Monday
  return ` ${WEEKDAY_NAMES[weekday]}`;
}

function hasCalendarRules(
  rows: ScheduleData[],
  specialHours: ScheduleData[],
): boolean {
  return (
    specialHours.length > 0 ||
    rows.some(
      (row) => row.valid_from || row.valid_to || getOrdinals(row).length > 0,
    )
  );
}

const isWithin = (
  date: string,
  from: string | null | undefined,
  to: string | null | undefined,
) => (!from || from.slice(0, 10) <= date) && (!to || date <= to.slice(0, 10));

function matchesOrdinal(row: ScheduleData, date: Date): boolean {
  const ordinals = getOrdinals(row);
  if (!ordinals.length) {
    return true;
  }
  const dayOfMonth = date.getUTCDate();
  const daysInMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return ordinals.some((ordinal) =>
    ordinal > 0
      ? Math.ceil(dayOfMonth / 7) === ordinal
      : Math.ceil((daysInMonth - dayOfMonth + 1) / 7) === -ordinal,
  );
}

// Rows that repeat every few weeks or months count from valid_from, as the
// API's openAt search does: by calendar month, or by week starting on Monday.
function matchesInterval(row: ScheduleData, date: Date): boolean {
  if (!repeatsEveryFew(row)) return true;
  if (!row.valid_from) return false;
  const start = parseDate(row.valid_from);
  if (row.freq === "MONTHLY") {
    const months =
      (date.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      date.getUTCMonth() -
      start.getUTCMonth();
    return months % row.interval! === 0;
  }
  const monday = (day: Date) => addDays(day, 1 - toWeekday(day.getUTCDay()));
  const weeks = Math.round(
    (monday(date).getTime() - monday(start).getTime()) /
      (7 * MINUTES_PER_DAY * 60 * 1000),
  );
  return weeks % row.interval! === 0;
}

// Today's date (as a UTC midnight) and the minutes into it, in New York.
function newYorkToday(now: Date): { date: Date; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) =>
    parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
  return {
    date: new Date(Date.UTC(part("year"), part("month") - 1, part("day"))),
    minutes: (part("hour") % 24) * 60 + part("minute"),
  };
}

const addDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * MINUTES_PER_DAY * 60 * 1000);

// Like describeDay, but past a week it names the date: " Friday, November 13".
function describeCalendarDay(target: number, today: Date): string {
  const dayDifference = Math.floor(target / MINUTES_PER_DAY);
  if (dayDifference === 0) return "";
  if (dayDifference === 1) return " tomorrow";
  const date = addDays(today, dayDifference);
  const weekday = WEEKDAY_NAMES[toWeekday(date.getUTCDay()) - 1];
  if (dayDifference <= 7) return ` ${weekday}`;
  return ` ${weekday}, ${formatDate(date.toISOString(), false)}`;
}

// The rows that apply on a calendar date (a UTC midnight): the special-hours
// entries covering it, which replace the regular hours (`open` holds those
// with hours, so a closed entry leaves it empty), or else the regular rows for
// that weekday, season and week of the month.
function rowsForDate(
  rows: ScheduleData[],
  specialHours: ScheduleData[],
  date: Date,
): { open: ScheduleData[]; special: ScheduleData[] } {
  const isoDate = date.toISOString().slice(0, 10);
  const weekday = toWeekday(date.getUTCDay());
  const hasHours = (row: ScheduleData) =>
    !row.closed && !!row.opens_at && !!row.closes_at;
  const special = specialHours.filter(
    (entry) =>
      (entry.weekday == null || toWeekday(entry.weekday) === weekday) &&
      isWithin(isoDate, entry.valid_from, entry.valid_to || entry.valid_from),
  );
  if (special.length) {
    return { open: special.filter(hasHours), special };
  }
  const open = rows.filter(
    (row) =>
      hasHours(row) &&
      row.weekday != null &&
      toWeekday(row.weekday) === weekday &&
      isWithin(isoDate, row.valid_from, row.valid_to) &&
      matchesOrdinal(row, date) &&
      matchesInterval(row, date),
  );
  return { open, special: [] };
}

export interface DaySchedule {
  date: string; // YYYY-MM-DD
  // e.g. ["9 AM–12 PM", "1–5 PM"]; empty when closed.
  hours: string[];
  // The same ranges in minutes since the start of the day, with any notes to
  // show beside them.
  intervals: Interval[];
  // Set when special hours replace the regular hours on this date.
  special: { label: string | null; closed: boolean } | null;
  // Notes on the whole day's hours.
  notes: string[];
}

// The hours on one date (YYYY-MM-DD), for the calendar view.
export function getDaySchedule(
  schedule: YourPeerLegacyScheduleData,
  specialHours: ScheduleData[],
  date: string,
): DaySchedule {
  const rows = allRows(schedule);
  const day = parseDate(date);
  const { open, special } = rowsForDate(rows, specialHours, day);
  const notesBeside = getNotesBesideTimes(rows);
  // Special hours' descriptions name the day ("Thanksgiving"): see `special`.
  const openIntervals = open.map((row) =>
    special.length
      ? toInterval(row.opens_at, row.closes_at)
      : rowInterval(row, notesBeside),
  );
  // Hours that run past midnight the day before carry on into this one,
  // e.g. Friday 8 PM–2 AM shows Saturday as open 12–2 AM. Special hours on
  // this date replace everything on it, so a closure ends them at midnight.
  const carriedOver = special.length
    ? []
    : rowsForDate(rows, specialHours, addDays(day, -1))
        .open.map((row) => rowInterval(row, notesBeside))
        .filter(({ close }) => close > MINUTES_PER_DAY)
        .map((interval) => ({
          ...interval,
          open: 0,
          close: interval.close - MINUTES_PER_DAY,
        }));
  const intervals = mergeIntervals([...carriedOver, ...openIntervals]);
  // Overnight hours entered as two rows split at midnight (Monday 21:00–23:59
  // and Tuesday 00:00–06:00) read "9 PM–6 AM (next day)", as in the weekly
  // sentence. Days open all day are left as they are.
  const last = intervals[intervals.length - 1];
  if (last && last.open > 0 && last.close === MINUTES_PER_DAY) {
    const morning = rowsForDate(rows, specialHours, addDays(day, 1))
      .open.map((row) => rowInterval(row, notesBeside))
      .find(
        ({ open, close, note }) =>
          open === 0 && close < MINUTES_PER_DAY && note === last.note,
      );
    if (morning) last.close += morning.close;
  }
  const unique = (items: (string | null | undefined)[]) =>
    Array.from(
      new Set(items.map((item) => item?.trim()).filter(Boolean)),
    ) as string[];
  return {
    date,
    hours: intervals.map(formatInterval),
    intervals,
    special: special.length
      ? {
          label: unique(special.map((entry) => entry.description))[0] || null,
          closed: !open.length,
        }
      : null,
    notes: special.length
      ? []
      : unique(open.map((row) => row.description)).filter(
          (note) => !notesBeside.has(note),
        ),
  };
}

// All of a day's hours, with their notes: "9–10 AM (Seniors), 10 AM–2 PM".
export const describeDayHours = (day: DaySchedule): string =>
  day.intervals.map(formatIntervalWithNote).join(", ");

// Today's date in New York, as YYYY-MM-DD.
export function newYorkDate(now: Date): string {
  return newYorkToday(now).date.toISOString().slice(0, 10);
}

// The time range to show for a day when there's room for only one: on today,
// the one open now or the next one (else the last); on other days, the first.
export function getRelevantHours(day: DaySchedule, now: Date): string | null {
  if (!day.hours.length) return null;
  const { date, minutes } = newYorkToday(now);
  if (day.date !== date.toISOString().slice(0, 10)) return day.hours[0];
  const index = day.intervals.findIndex(({ close }) => minutes < close);
  return day.hours[index === -1 ? day.hours.length - 1 : index];
}

// The open status for schedules with dates, monthly rules or special hours:
// lays out the actual calendar days from yesterday onwards instead of one
// week. Like Google's special hours, a dated entry replaces the regular hours
// on its dates, either closing the service or giving it other hours.
function getCalendarOpenStatus(
  rows: ScheduleData[],
  now: Date,
  specialHours: ScheduleData[],
): OpenStatus | null {
  const { date: today, minutes: current } = newYorkToday(now);

  const rowsByOffset = new Map<number, ReturnType<typeof rowsForDate>>();
  const rowsOn = (offset: number) => {
    if (!rowsByOffset.has(offset)) {
      rowsByOffset.set(
        offset,
        rowsForDate(rows, specialHours, addDays(today, offset)),
      );
    }
    return rowsByOffset.get(offset)!;
  };
  // The open intervals on the day `offset` days from today, in minutes from
  // the start of today. Special hours on the next date replace everything on
  // it, so hours running past midnight end there.
  const intervalsOn = (offset: number): Interval[] => {
    const endOfDay = rowsOn(offset + 1).special.length
      ? MINUTES_PER_DAY
      : Infinity;
    const dayStart = offset * MINUTES_PER_DAY;
    return rowsOn(offset).open.map((row) => {
      const { open, close } = toInterval(row.opens_at, row.closes_at);
      return {
        open: dayStart + open,
        close: dayStart + Math.min(close, endOfDay),
      };
    });
  };

  const timeline = mergeIntervals(
    Array.from({ length: CALENDAR_LOOKAHEAD_DAYS + 2 }, (_, index) =>
      intervalsOn(index - 1),
    ).flat(),
  );

  let openInterval = timeline.find(
    ({ open, close }) => open <= current && current < close,
  );
  if (openInterval) {
    // Open to the end of the days looked at: follow the hours on from there
    // until they close, so the lookahead's end isn't taken for a closing time.
    let close = openInterval.close;
    let offset = CALENDAR_LOOKAHEAD_DAYS + 1;
    for (; close >= offset * MINUTES_PER_DAY; offset++) {
      if (offset > CALENDAR_CLOSING_LIMIT_DAYS) {
        return { open: true, closingSoon: false, label: "Open now" };
      }
      intervalsOn(offset)
        .filter(({ open }) => open <= close)
        .forEach((interval) => (close = Math.max(close, interval.close)));
    }
    openInterval = { ...openInterval, close };
  }
  if (openInterval) {
    const closingSoon = openInterval.close - current <= CLOSING_SOON_MINUTES;
    const closesAt = `${describeCalendarDay(openInterval.close, today)} at ${formatTime(openInterval.close)}`;
    return {
      open: true,
      closingSoon,
      label: closingSoon
        ? `Open now · Closes soon${closesAt}`
        : `Open now · Closes${closesAt}`,
    };
  }

  const next = timeline.find(({ open }) => open > current);
  if (!next) {
    return null;
  }
  return {
    open: false,
    closingSoon: false,
    label: `Closed · Opens${describeCalendarDay(next.open, today)} at ${formatTime(next.open)}`,
  };
}

export function getOpenStatus(
  schedule: YourPeerLegacyScheduleData,
  now: Date,
  specialHours: ScheduleData[] = [],
): OpenStatus | null {
  const rows = allRows(schedule);
  if (hasCalendarRules(rows, specialHours)) {
    return getCalendarOpenStatus(rows, now, specialHours);
  }

  const normalized = normalizeSchedule(schedule);
  if (!Object.keys(normalized).length) {
    return null;
  }
  if (isOpen24_7(normalized)) {
    return { open: true, closingSoon: false, label: "Open now" };
  }

  // Lay the week out on one timeline, with copies of the previous and next
  // week so that overnight hours crossing Sunday night are covered.
  const weekly = Object.entries(normalized).flatMap(([weekday, intervals]) =>
    intervals.map(({ open, close }) => {
      const dayStart = (parseInt(weekday, 10) - 1) * MINUTES_PER_DAY;
      return { open: dayStart + open, close: dayStart + close };
    }),
  );
  const timeline = mergeIntervals(
    [-MINUTES_PER_WEEK, 0, MINUTES_PER_WEEK].flatMap((offset) =>
      weekly.map(({ open, close }) => ({
        open: open + offset,
        close: close + offset,
      })),
    ),
  );

  const current = minutesIntoWeek(now);
  const openInterval = timeline.find(
    ({ open, close }) => open <= current && current < close,
  );
  if (openInterval) {
    const closingSoon = openInterval.close - current <= CLOSING_SOON_MINUTES;
    const closesAt = `${describeDay(openInterval.close, current)} at ${formatTime(openInterval.close)}`;
    return {
      open: true,
      closingSoon,
      label: closingSoon
        ? `Open now · Closes soon${closesAt}`
        : `Open now · Closes${closesAt}`,
    };
  }

  const next = timeline.find(({ open }) => open > current);
  if (!next) {
    return null;
  }
  return {
    open: false,
    closingSoon: false,
    label: `Closed · Opens${describeDay(next.open, current)} at ${formatTime(next.open)}`,
  };
}
