import { describe, expect, it } from "vitest";
import { getServiceLanguageNames } from "@/components/service-languages";

describe("getServiceLanguageNames", () => {
  it("returns no names when a service has no languages", () => {
    expect(getServiceLanguageNames([])).toEqual([]);
    expect(getServiceLanguageNames(null)).toEqual([]);
  });

  it("uses display names, trims and deduplicates them", () => {
    expect(
      getServiceLanguageNames([
        { name: "Spanish", language: "es" },
        { name: " English ", language: "en" },
        { name: "english", language: "en" },
        { name: "", language: "fr" },
      ]),
    ).toEqual(["English", "fr", "Spanish"]);
  });
});
