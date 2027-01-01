import { describe, expect, it } from "vitest";

import { nameOfDay } from "@/text/format";

describe("the name of a day", () => {
  const now = new Date(2027, 0, 1, 0, 5).getTime();
  it.each([
    ["Hôm nay", new Date(2027, 0, 1, 0, 1)],
    ["Hôm qua", new Date(2026, 11, 31, 0, 1)],
    ["Thứ Tư, 30/12/2026", new Date(2026, 11, 30, 23, 59)],
  ])("is %s", (name, moment) => {
    expect(nameOfDay(moment.getTime(), now)).toBe(name);
  });
});
