import { expect, it } from "vitest";
import { weeklyDates } from "./weeklyDates";

it("lists the chosen weekdays from tomorrow on, across a month and a clock change", () => {
  const wednesday = new Date(2027, 2, 24, 23, 30); // UK clocks change on 28 March 2027
  expect(weeklyDates([0, 2], 2, wednesday)).toEqual(["2027-03-29", "2027-03-31", "2027-04-05", "2027-04-07"]);
  expect(weeklyDates([], 4, wednesday)).toEqual([]);
});
