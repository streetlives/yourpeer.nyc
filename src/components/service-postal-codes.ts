/** An empty postal_codes array means that an area has no ZIP restriction. */
export function getRestrictedPostalCodes(
  areas: { postal_codes: string[] | null }[] | null | undefined,
): string[] {
  if (!areas?.length || areas.some((area) => !area.postal_codes?.length)) {
    return [];
  }

  return Array.from(
    new Set(
      areas.flatMap((area) =>
        (area.postal_codes ?? []).map((code) => code.trim()).filter(Boolean),
      ),
    ),
  ).sort();
}
