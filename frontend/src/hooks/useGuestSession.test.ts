import { describe, expect, it } from "vitest";
import { codesByPhone } from "./useGuestSession";

describe("codesByPhone", () => {
  it("groups codes per phone and never sends more than 50 at once", () => {
    const many = Array.from({ length: 51 }, (_, i) => ({ client_phone: "1", confirmation_code: `C${i}` }));
    const groups = codesByPhone([...many, { client_phone: "2", confirmation_code: "X" }]);
    expect(groups.map(([phone, codes]) => [phone, codes.length])).toEqual([["1", 50], ["1", 1], ["2", 1]]);
    expect(codesByPhone([])).toEqual([]);
  });
});
