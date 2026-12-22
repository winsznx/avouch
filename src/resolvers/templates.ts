import { BINDINGS, type Binding, type Template, type TemplateBlock, type TemplateField, type TemplateSection, validateTemplate } from "../core/template";
import type { Feed, Role } from "../core/types";
import { BUILT_IN_TEMPLATES, findBuiltIn } from "../../templates";
import * as store from "../storage/repos";
import { type Caller, UserError, getTemplate, listCustomTemplates, putTemplate } from "./context";

const FEEDS: Feed[] = ["work", "instruction", "school", "offJob"];
const ROLES: Role[] = ["trainee", "supervisor", "coordinator"];

async function canEditTemplates(caller: Caller): Promise<boolean> {
  const [supervised, coordinated] = await Promise.all([
    store.placements.listBy("supervisorAccountId", caller.accountId),
    store.placements.listBy("coordinatorAccountId", caller.accountId),
  ]);
  const roles = await store.siteRoles.get("site");
  return supervised.length > 0 || coordinated.length > 0 || (roles?.coordinators.includes(caller.accountId) ?? false);
}

export async function listTemplates(): Promise<Template[]> {
  return [...BUILT_IN_TEMPLATES, ...(await listCustomTemplates())];
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function field(raw: TemplateField): TemplateField {
  const bind = BINDINGS.find((candidate): candidate is Binding => candidate === raw.bind) ?? "none";
  return { label: text(raw.label, 200), bind };
}

function section(raw: TemplateSection): TemplateSection {
  return {
    label: text(raw.label, 200),
    rowMode: raw.rowMode === "perDay" ? "perDay" : "perWeek",
    feeds: Array.isArray(raw.feeds) ? FEEDS.filter((feed) => raw.feeds.includes(feed)) : [],
    columns: Array.isArray(raw.columns) ? raw.columns.slice(0, 12).map(field) : [],
  };
}

function block(raw: TemplateBlock): TemplateBlock {
  return {
    kind: raw.kind === "signature" ? "signature" : "comment",
    label: text(raw.label, 200),
    role: ROLES.find((role) => role === raw.role) ?? "supervisor",
  };
}

export async function saveTemplate(caller: Caller, raw: Template): Promise<Template[]> {
  if (!(await canEditTemplates(caller))) throw new UserError("Supervisors and coordinators edit templates.");
  if (findBuiltIn(raw.id)) throw new UserError("Built-in templates are read-only. Duplicate it first.");
  const current = await store.templates.get(raw.id);
  if (!current) throw new UserError("Duplicate a template before editing it.");
  const next: Template = {
    ...current,
    title: text(raw.title, 200),
    objectiveLabel: text(raw.objectiveLabel, 200) || current.objectiveLabel,
    voice: raw.voice === "keywords" ? "keywords" : "sentences",
    header: Array.isArray(raw.header) ? raw.header.slice(0, 20).map(field) : [],
    sections: Array.isArray(raw.sections) ? raw.sections.slice(0, 10).map(section) : [],
    attestation: typeof raw.attestation === "string" && raw.attestation.trim() !== "" ? text(raw.attestation, 1000) : null,
    blocks: Array.isArray(raw.blocks) ? raw.blocks.slice(0, 10).map(block) : [],
    footer: text(raw.footer, 1000),
    version: current.version + 1,
    builtIn: false,
  };
  const problem = validateTemplate(next);
  if (problem) throw new UserError(problem);
  await putTemplate(next);
  return listTemplates();
}

export async function duplicateTemplate(caller: Caller, templateId: string): Promise<Template[]> {
  if (!(await canEditTemplates(caller))) throw new UserError("Supervisors and coordinators edit templates.");
  const source = await getTemplate(templateId);
  const copy: Template = {
    ...source,
    id: store.newId("tpl"),
    version: 1,
    title: `${source.title} (copy)`,
    builtIn: false,
  };
  await putTemplate(copy);
  return listTemplates();
}
