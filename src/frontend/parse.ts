export interface ObjectiveDraft {
  id: string | null;
  code: string;
  title: string;
  description: string;
}

export function parseObjectiveList(text: string): ObjectiveDraft[] {
  const drafts: ObjectiveDraft[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "") continue;
    const match = /^(\S+)\s+(?:[-\u2013]\s+)?(.+)$/.exec(line);
    const code = match?.[1]?.replace(/[.:)]$/, "");
    if (code && match?.[2]) {
      drafts.push({ id: null, code, title: match[2].trim(), description: "" });
    }
  }
  return drafts;
}

export function parseHolidays(text: string): { holidays: { date: string; name: string }[]; bad: string | null } {
  const holidays: { date: string; name: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "") continue;
    const match = /^(\d{4}-\d{2}-\d{2})\s+(.+)$/.exec(line);
    if (!match?.[1] || !match[2]) return { holidays, bad: line };
    holidays.push({ date: match[1], name: match[2].trim() });
  }
  return { holidays, bad: null };
}
