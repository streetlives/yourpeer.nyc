import { describe, test, expect } from "vitest";
import {
  formatSchedule,
  getDaySchedule,
  getOpenStatus,
} from "../schedule-format";
import { ScheduleData, YourPeerLegacyScheduleData } from "../common";

// Closures entered in GoGetta's "Add a holiday or exception" dialog, as the
// API returns them. December 2026 is EST (UTC-5): Dec 25 is a Friday, Dec 16
// the 3rd Wednesday.
const row = (extra: Partial<ScheduleData>): ScheduleData =>
  ({
    id: "row",
    closed: false,
    opens_at: null,
    closes_at: null,
    start_date: null,
    end_date: null,
    weekday: null,
    occasion: null,
    ...extra,
  }) as unknown as ScheduleData;

const open = (weekday: number, extra: Partial<ScheduleData> = {}) =>
  row({
    weekday,
    freq: "WEEKLY",
    byday: ["MO", "TU", "WE", "TH", "FR", "SA", "SU"][weekday - 1],
    opens_at: "09:00:00",
    closes_at: "17:00:00",
    ...extra,
  });

const weekdays: YourPeerLegacyScheduleData = Object.fromEntries(
  [1, 2, 3, 4, 5].map((day) => [day, [open(day)]]),
);

const christmas = row({
  closed: true,
  freq: "YEARLY",
  bymonth: "12",
  bymonthday: "25",
  description: "Christmas",
});
const thanksgiving = row({
  closed: true,
  freq: "YEARLY",
  bymonth: "11",
  byday: "4TH",
  description: "Thanksgiving",
});
const thirdWednesday = row({ closed: true, freq: "MONTHLY", byday: "3WE" });
const firstSevenDates = row({
  closed: true,
  freq: "MONTHLY",
  bymonthday: "1,2,3,4,5,6,7",
});
const august = row({
  closed: true,
  freq: "YEARLY",
  bymonth: "8",
  bymonthday: Array.from({ length: 31 }, (_, i) => i + 1).join(","),
});
const at = (isoLocal: string) => new Date(`${isoLocal}-05:00`);

describe("closures that repeat", () => {
  test("Christmas Saturday date bands describe and close only the three Saturdays after Christmas", () => {
    const saturday: YourPeerLegacyScheduleData = {
      6: [open(6, { opens_at: "10:00:00", closes_at: "12:00:00" })],
    };
    const christmasSaturdays = [
      row({
        closed: true,
        occasion: "Christmas",
        freq: "YEARLY",
        byday: "SA",
        bymonth: "12",
        bymonthday: "26,27,28,29,30,31",
      }),
      row({
        closed: true,
        occasion: "Christmas",
        freq: "YEARLY",
        byday: "SA",
        bymonth: "1",
        bymonthday: "1,2,3,4,5,6,7,8,9,10,11,12,13,14,15",
      }),
    ];
    const summary = formatSchedule(saturday, christmasSaturdays);
    expect(summary).toContain(
      "Saturdays falling on December 26–31, every year",
    );
    expect(summary).toContain("Saturdays falling on January 1–15, every year");
    expect(summary).toContain("(Christmas)");
    for (const date of [
      "2026-12-26",
      "2027-01-02",
      "2027-01-09",
      "2028-01-01",
      "2028-01-08",
      "2028-01-15",
    ]) {
      expect(getDaySchedule(saturday, christmasSaturdays, date)).toMatchObject({
        hours: [],
        special: { closed: true, label: "Christmas" },
      });
    }
    expect(
      getDaySchedule(saturday, christmasSaturdays, "2027-01-16").hours,
    ).not.toEqual([]);
  });
  test.each<[string, ScheduleData[], string]>([
    ["every December 25", [christmas], "Closed every December 25 (Christmas)"],
    [
      "every 4th Thursday of November",
      [thanksgiving],
      "Closed every 4th Thursday of November (Thanksgiving)",
    ],
    [
      "the 3rd Wednesday of every month",
      [thirdWednesday],
      "Closed the 3rd Wednesday of every month",
    ],
    ["all of August every year", [august], "Closed all of August every year"],
    [
      "dates 1–7 of every month",
      [firstSevenDates],
      "Closed dates 1–7 of every month",
    ],
    [
      "the last day of every month",
      [row({ closed: true, freq: "MONTHLY", bymonthday: "-1" })],
      "Closed the last day of every month",
    ],
    [
      "Christmas to New Year as two yearly rows",
      [
        row({
          closed: true,
          freq: "YEARLY",
          bymonth: "12",
          bymonthday: "25,26,27,28,29,30,31",
          description: "Christmas and New Year",
        }),
        row({
          closed: true,
          freq: "YEARLY",
          bymonth: "1",
          bymonthday: "1",
          description: "Christmas and New Year",
        }),
      ],
      "Closed every December 25 to January 1 (Christmas and New Year)",
    ],
    [
      "a range within a month, a date, and a holiday that moves, with one note",
      [
        row({
          closed: true,
          freq: "YEARLY",
          bymonth: "12",
          bymonthday: "24,25,26,31",
          description: "Holidays",
        }),
        row({
          closed: true,
          freq: "YEARLY",
          bymonth: "1",
          bymonthday: "1",
          description: "Holidays",
        }),
        { ...thanksgiving, description: "Holidays" },
      ],
      "Closed every December 24 to December 26, every December 31 to January 1, and every 4th Thursday of November (Holidays)",
    ],
    [
      "several, with dates they stop or start",
      [
        christmas,
        row({ ...thirdWednesday, valid_to: "2027-06-30" } as ScheduleData),
      ],
      "Closed every December 25 (Christmas) and the 3rd Wednesday of every month until June 30, 2027",
    ],
  ])("are described: %s", (_, closures, expected) => {
    expect(formatSchedule(weekdays, closures)).toBe(
      `Mon–Fri: 9 AM–5 PM\n${expected}`,
    );
  });

  test("a year it's open anyway is named from today", () => {
    const skipping = { ...christmas, exdates: ["2025-12-25", "2026-12-25"] };
    expect(
      formatSchedule(weekdays, [skipping], at("2026-12-01T12:00:00")),
    ).toBe(
      "Mon–Fri: 9 AM–5 PM\nClosed every December 25 (Christmas), except December 25, 2026",
    );
  });

  test("close the calendar on the days they fall", () => {
    expect(getDaySchedule(weekdays, [christmas], "2026-12-25")).toEqual({
      date: "2026-12-25",
      hours: [],
      intervals: [],
      special: { label: "Christmas", closed: true },
    });
    expect(getDaySchedule(weekdays, [christmas], "2026-12-24").hours).toEqual([
      "9 AM–5 PM",
    ]);
    expect(
      getDaySchedule(weekdays, [thirdWednesday], "2026-12-16"),
    ).toMatchObject({ hours: [], special: { label: null, closed: true } });
    expect(
      getDaySchedule(weekdays, [thirdWednesday], "2026-12-09").hours,
    ).toEqual(["9 AM–5 PM"]);
    expect(
      getDaySchedule(weekdays, [thanksgiving], "2027-11-25").hours,
    ).toEqual([]);
  });

  test("a monthly date range closes the first seven dates, not an entire weekday week", () => {
    expect(
      getDaySchedule({ 3: [open(3)] }, [firstSevenDates], "2026-12-02"),
    ).toMatchObject({
      hours: [],
      special: { closed: true, rule: "dates 1–7 of every month" },
    });
    expect(
      getDaySchedule({ 3: [open(3)] }, [firstSevenDates], "2026-12-09").hours,
    ).toEqual(["9 AM–5 PM"]);
    expect(
      getDaySchedule({ 3: [open(3)] }, [firstSevenDates], "2027-01-06").hours,
    ).toEqual([]);
  });

  test("a whole-month yearly closure marks August and leaves September hours intact", () => {
    expect(getDaySchedule(weekdays, [august], "2027-08-02")).toMatchObject({
      hours: [],
      special: { closed: true, rule: "all of August every year" },
    });
    expect(getDaySchedule(weekdays, [august], "2027-09-01").hours).toEqual([
      "9 AM–5 PM",
    ]);
  });

  test("count in the open status", () => {
    expect(
      getOpenStatus(weekdays, at("2026-12-25T12:00:00"), [christmas])?.label,
    ).toBe("Closed · Opens Monday at 9 AM");
    expect(
      getOpenStatus(weekdays, at("2026-12-24T18:00:00"), [christmas])?.label,
    ).toBe("Closed · Opens Monday at 9 AM");
    expect(
      getOpenStatus(weekdays, at("2026-12-16T12:00:00"), [thirdWednesday])
        ?.label,
    ).toBe("Closed · Opens tomorrow at 9 AM");
  });

  test("give way to a one-off on the same date", () => {
    const shortChristmas = row({
      valid_from: "2026-12-25",
      valid_to: "2026-12-25",
      opens_at: "10:00:00",
      closes_at: "14:00:00",
    });
    expect(
      getDaySchedule(weekdays, [christmas, shortChristmas], "2026-12-25").hours,
    ).toEqual(["10 AM–2 PM"]);
    expect(
      getDaySchedule(weekdays, [christmas, shortChristmas], "2027-12-24").hours,
    ).toEqual(["9 AM–5 PM"]);
  });

  test("come after dates with other hours", () => {
    const shortEve = row({
      valid_from: "2026-12-24",
      valid_to: "2026-12-24",
      opens_at: "09:00:00",
      closes_at: "13:00:00",
    });
    const closedDay = row({
      closed: true,
      valid_from: "2026-12-28",
      valid_to: "2026-12-28",
    });
    expect(formatSchedule(weekdays, [christmas, shortEve, closedDay])).toBe(
      [
        "Mon–Fri: 9 AM–5 PM",
        "Except December 24: Open 9 AM–1 PM",
        "Closed every December 25 (Christmas)",
        "Closed December 28",
      ].join("\n"),
    );
  });

  test("only closures, with no hours", () => {
    expect(formatSchedule({}, [christmas])).toBe(
      "Closed every December 25 (Christmas)",
    );
  });
});

describe("hours in some months only", () => {
  const summer = { 6: [open(6, { bymonth: "6,7,8" })] };

  test("are described with their months", () => {
    expect(formatSchedule({ ...weekdays, ...summer })).toBe(
      "Mon–Fri: 9 AM–5 PM\nSat: 9 AM–5 PM (June to August)",
    );
    expect(formatSchedule({ 6: [open(6, { bymonth: "12,1,2" })] })).toBe(
      "Sat: 9 AM–5 PM (December to February)",
    );
    expect(formatSchedule({ 6: [open(6, { bymonth: "3,10" })] })).toBe(
      "Sat: 9 AM–5 PM (March and October)",
    );
  });

  test("only open in those months", () => {
    expect(getDaySchedule(summer, [], "2027-06-05").hours).toEqual([
      "9 AM–5 PM",
    ]);
    expect(getDaySchedule(summer, [], "2027-05-29").hours).toEqual([]);
    // Sat May 22, 2027 (EDT): not open the 29th, so next in June.
    expect(
      getOpenStatus(summer, new Date("2027-05-22T12:00:00-04:00"))?.label,
    ).toBe("Closed · Opens Saturday, June 5 at 9 AM");
  });
});

describe("skipped dates", () => {
  const skipping: YourPeerLegacyScheduleData = {
    ...weekdays,
    4: [open(4, { exdates: ["2026-12-24", "2026-12-03"] })],
  };

  test("close the calendar on that date only", () => {
    expect(getDaySchedule(skipping, [], "2026-12-24")).toMatchObject({
      hours: [],
      special: null,
    });
    expect(getDaySchedule(skipping, [], "2026-12-17").hours).toEqual([
      "9 AM–5 PM",
    ]);
  });

  test("are named from today on", () => {
    expect(formatSchedule(skipping, [], at("2026-12-10T12:00:00"))).toBe(
      "Mon–Fri: 9 AM–5 PM\nClosed December 24",
    );
    // Without today, past dates can't be told apart, so none are named.
    expect(formatSchedule(skipping, [])).toBe("Mon–Fri: 9 AM–5 PM");
  });

  test("keep the hours other series give that day", () => {
    const evenings = {
      4: [
        open(4, { exdates: ["2026-12-24"] }),
        open(4, { opens_at: "18:00:00", closes_at: "20:00:00" }),
      ],
    };
    expect(formatSchedule(evenings, [], at("2026-12-10T12:00:00"))).toBe(
      "Thu: 9 AM–5 PM and 6–8 PM\nExcept December 24: Open 6–8 PM",
    );
  });
});
