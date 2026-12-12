import { describe, expect, it } from "vitest";
import { getRestrictedPostalCodes } from "@/components/service-postal-codes";

describe("getRestrictedPostalCodes", () => {
  it("treats no areas and an empty area as unrestricted", () => {
    expect(getRestrictedPostalCodes([])).toEqual([]);
    expect(getRestrictedPostalCodes([{ postal_codes: [] }])).toEqual([]);
    expect(
      getRestrictedPostalCodes([
        { postal_codes: ["10022"] },
        { postal_codes: [] },
      ]),
    ).toEqual([]);
  });

  it("combines and deduplicates ZIPs across areas", () => {
    expect(
      getRestrictedPostalCodes([
        { postal_codes: ["10023", " 10022 "] },
        { postal_codes: ["10022", "10024"] },
      ]),
    ).toEqual(["10022", "10023", "10024"]);
  });
});
