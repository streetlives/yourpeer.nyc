type ServiceLanguage = { name: string | null; language: string | null };

export function getServiceLanguageNames(
  languages: ServiceLanguage[] | null | undefined,
): string[] {
  const names = new Map<string, string>();
  for (const language of languages ?? []) {
    const name = (language.name || language.language || "").trim();
    const key = name.toLowerCase();
    if (name && !names.has(key)) names.set(key, name);
  }
  return Array.from(names.values()).sort((a, b) => a.localeCompare(b));
}
