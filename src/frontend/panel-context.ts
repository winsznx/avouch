export const PANEL_MODULE_KEY = "avouch-review-panel";

export function asIssueKey(moduleKey: string, extension: unknown): string | null {
  if (moduleKey !== PANEL_MODULE_KEY || typeof extension !== "object" || extension === null) return null;
  const issue: unknown = Reflect.get(extension, "issue");
  if (typeof issue !== "object" || issue === null) return null;
  const key: unknown = Reflect.get(issue, "key");
  return typeof key === "string" ? key : null;
}
