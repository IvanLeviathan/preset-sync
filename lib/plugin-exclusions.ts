export function parsePluginExclusions(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return [...new Set(value.split(/[\s,]+/).filter(Boolean))];
}
