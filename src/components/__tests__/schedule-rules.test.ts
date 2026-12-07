import { describe, test, expect } from "vitest";
import { isOpenAt, ScheduleRow } from "../schedule-rules";
import { cases } from "./schedule-cases.json";

// The cases the API's openAt search and gogetta are tested against too. Keep
// schedule-cases.json identical to streetlives-api's
// test/fixtures/schedule-cases.json.
describe("schedule cases", () => {
  test.each(cases)("$name", ({ rows, checks }) => {
    checks.forEach(({ at, open }) => {
      const [date, time] = at.split("T");
      const [hours, minutes] = time.split(":").map(Number);
      expect({
        at,
        open: isOpenAt(rows as ScheduleRow[], date, hours * 60 + minutes),
      }).toEqual({ at, open });
    });
  });
});
