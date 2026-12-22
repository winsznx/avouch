import { useMemo, useState, type ReactNode } from "react";
import { layoutWeek } from "../../core/print";
import {
  BINDINGS,
  validateTemplate,
  type Binding,
  type Template,
  type TemplateBlock,
  type TemplateField,
  type TemplateSection,
} from "../../core/template";
import type { Feed, Role } from "../../core/types";
import type { PrintableWeek } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { Chip } from "../components/chip";
import { InlineError } from "../components/error-state";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { PrintPreview } from "../components/print-preview";
import { copy } from "../content/copy";
import { sampleWeek } from "../sample-week";
import { useViewer } from "../viewer";

const FEEDS: Feed[] = ["work", "instruction", "school", "offJob"];
const ROLES: Role[] = ["trainee", "supervisor", "coordinator"];

function toBinding(value: string): Binding {
  return BINDINGS.find((binding) => binding === value) ?? "none";
}

function toRole(value: string): Role {
  return ROLES.find((role) => role === value) ?? "supervisor";
}

export function TemplatesRoute(): ReactNode {
  const templates = useCall("listTemplates", {});
  return (
    <div className="page page-wide">
      <header className="page-header">
        <h1>{copy.templates.title}</h1>
        <p className="page-sub">{copy.templates.lede}</p>
      </header>
      <LoadState loaded={templates} rows={6}>
        {(list) => <Templates list={list} onList={templates.setData} />}
      </LoadState>
    </div>
  );
}

function Templates({ list, onList }: { list: Template[]; onList: (list: Template[]) => void }): ReactNode {
  const action = useAction();
  const [editingId, setEditingId] = useState<string | null>(null);
  const builtIn = list.filter((template) => template.builtIn);
  const custom = list.filter((template) => !template.builtIn);
  const editing = custom.find((template) => template.id === editingId) ?? null;

  const duplicate = async (templateId: string): Promise<void> => {
    const before = new Set(list.map((template) => template.id));
    const result = await action.run(() => call("duplicateTemplate", { templateId }));
    if (result.ok) {
      onList(result.value);
      const created = result.value.find((template) => !before.has(template.id));
      if (created) setEditingId(created.id);
    }
  };

  const row = (template: Template): ReactNode => (
    <li key={template.id} className="template-row">
      <div>
        <p className="template-title">{template.title}</p>
        <p className="muted">
          {copy.templates.version(template.version)}
          {template.builtIn ? (
            <>
              {" "}
              <Chip>{copy.templates.builtIn}</Chip>
            </>
          ) : null}
        </p>
      </div>
      <div className="form-actions">
        {!template.builtIn ? (
          <button
            type="button"
            className="button"
            onClick={() => setEditingId(template.id)}
            aria-pressed={editingId === template.id}
          >
            {copy.templates.edit}
          </button>
        ) : null}
        <button type="button" className="button" onClick={() => void duplicate(template.id)} disabled={action.busy}>
          {copy.templates.duplicate}
        </button>
      </div>
    </li>
  );

  return (
    <>
      <InlineError message={action.error} />
      <div className="templates-lists">
        <section className="card">
          <h2>{copy.templates.builtIn}</h2>
          <ul className="template-list">{builtIn.map(row)}</ul>
        </section>
        <section className="card">
          <h2>{copy.templates.custom}</h2>
          {custom.length === 0 ? <p className="muted">{copy.templates.noCustom}</p> : null}
          <ul className="template-list">{custom.map(row)}</ul>
        </section>
      </div>
      {editing ? <TemplateEditor key={editing.id} template={editing} onList={onList} /> : null}
    </>
  );
}

function TemplateEditor({ template, onList }: { template: Template; onList: (list: Template[]) => void }): ReactNode {
  const { viewer } = useViewer();
  const action = useAction();
  const [draft, setDraft] = useState<Template>(template);
  const [saved, setSaved] = useState(false);
  const practice = useCall(
    "getPrintableWeeks",
    { placementId: viewer.practicePlacementId ?? "", signedOnly: true },
    { skip: viewer.practicePlacementId === null },
  );
  const practiceWeek: PrintableWeek | null =
    practice.state === "ready" ? (practice.data[4] ?? practice.data[0] ?? null) : null;
  const problem = validateTemplate(draft);

  const model = useMemo(() => {
    const base = practiceWeek ?? sampleWeek(draft);
    return layoutWeek({ ...base, template: draft });
  }, [practiceWeek, draft]);

  const change = (patch: Partial<Template>): void => {
    setSaved(false);
    setDraft((current) => ({ ...current, ...patch }));
  };

  const save = async (): Promise<void> => {
    if (problem) return action.setError(problem);
    const result = await action.run(() => call("saveTemplate", { template: draft }));
    if (result.ok) {
      onList(result.value);
      const fresh = result.value.find((item) => item.id === draft.id);
      if (fresh) setDraft(fresh);
      setSaved(true);
    }
  };

  return (
    <section className="template-editor">
      <form
        className="card form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h2>{copy.templates.editorTitle(template.title)}</h2>
        <label className="field">
          <span>{copy.templates.fields.title}</span>
          <input value={draft.title} onChange={(event) => change({ title: event.target.value })} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>{copy.templates.fields.objectiveLabel}</span>
            <input value={draft.objectiveLabel} onChange={(event) => change({ objectiveLabel: event.target.value })} />
          </label>
          <label className="field">
            <span>{copy.templates.fields.voice}</span>
            <select
              value={draft.voice}
              onChange={(event) => change({ voice: event.target.value === "keywords" ? "keywords" : "sentences" })}
            >
              <option value="sentences">{copy.templates.voice.sentences}</option>
              <option value="keywords">{copy.templates.voice.keywords}</option>
            </select>
          </label>
        </div>

        <FieldList
          legend={copy.templates.fields.header}
          fields={draft.header}
          onChange={(header) => change({ header })}
          addLabel={copy.templates.addField}
        />

        <fieldset className="nested">
          <legend>{copy.templates.fields.sections}</legend>
          {draft.sections.map((section, index) => (
            <SectionEditor
              key={index}
              section={section}
              onChange={(next) => change({ sections: draft.sections.map((s, i) => (i === index ? next : s)) })}
              onRemove={() => change({ sections: draft.sections.filter((_, i) => i !== index) })}
            />
          ))}
          <button
            type="button"
            className="button"
            onClick={() =>
              change({
                sections: [
                  ...draft.sections,
                  { label: "", rowMode: "perDay", feeds: ["work"], columns: [{ label: "", bind: "line.text" }] },
                ],
              })
            }
          >
            {copy.templates.addSection}
          </button>
        </fieldset>

        <label className="field">
          <span>
            {copy.templates.fields.attestation} <small>({copy.common.optional})</small>
          </span>
          <textarea
            value={draft.attestation ?? ""}
            onChange={(event) => change({ attestation: event.target.value === "" ? null : event.target.value })}
            rows={2}
          />
        </label>

        <BlockList blocks={draft.blocks} onChange={(blocks) => change({ blocks })} />

        <label className="field">
          <span>{copy.templates.fields.footer}</span>
          <input value={draft.footer} onChange={(event) => change({ footer: event.target.value })} />
        </label>

        {problem ? <p className="inline-error">{problem}</p> : null}
        {saved ? <Notice tone="success">{copy.templates.saved}</Notice> : null}
        <InlineError message={action.error} />
        <div className="form-actions">
          <button type="submit" className="button button-primary" disabled={action.busy || problem !== null}>
            {action.busy ? copy.common.saving : copy.templates.save}
          </button>
        </div>
      </form>
      <aside className="template-preview">
        <h2>{copy.templates.preview}</h2>
        <p className="muted">{practiceWeek ? copy.templates.previewPractice : copy.templates.previewSample}</p>
        <PrintPreview model={model} />
      </aside>
    </section>
  );
}

function FieldList({
  legend,
  fields,
  onChange,
  addLabel,
}: {
  legend: string;
  fields: TemplateField[];
  onChange: (fields: TemplateField[]) => void;
  addLabel: string;
}): ReactNode {
  const update = (index: number, patch: Partial<TemplateField>): void =>
    onChange(fields.map((field, i) => (i === index ? { ...field, ...patch } : field)));
  return (
    <fieldset className="nested">
      <legend>{legend}</legend>
      {fields.map((field, index) => (
        <div key={index} className="field-row field-row-tight">
          <label className="field">
            <span>{copy.templates.fields.label}</span>
            <input value={field.label} onChange={(event) => update(index, { label: event.target.value })} />
          </label>
          <label className="field">
            <span>{copy.templates.fields.bind}</span>
            <select value={field.bind} onChange={(event) => update(index, { bind: toBinding(event.target.value) })}>
              {BINDINGS.map((binding) => (
                <option key={binding} value={binding}>
                  {binding}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button button-subtle"
            onClick={() => onChange(fields.filter((_, i) => i !== index))}
          >
            {copy.templates.removeItem}
          </button>
        </div>
      ))}
      <button type="button" className="button" onClick={() => onChange([...fields, { label: "", bind: "none" }])}>
        {addLabel}
      </button>
    </fieldset>
  );
}

function SectionEditor({
  section,
  onChange,
  onRemove,
}: {
  section: TemplateSection;
  onChange: (section: TemplateSection) => void;
  onRemove: () => void;
}): ReactNode {
  const toggleFeed = (feed: Feed): void =>
    onChange({
      ...section,
      feeds: section.feeds.includes(feed) ? section.feeds.filter((f) => f !== feed) : [...section.feeds, feed],
    });
  return (
    <div className="section-editor">
      <div className="field-row field-row-tight">
        <label className="field">
          <span>{copy.templates.fields.label}</span>
          <input value={section.label} onChange={(event) => onChange({ ...section, label: event.target.value })} />
        </label>
        <label className="field">
          <span>{copy.templates.fields.rowMode}</span>
          <select
            value={section.rowMode}
            onChange={(event) => onChange({ ...section, rowMode: event.target.value === "perWeek" ? "perWeek" : "perDay" })}
          >
            <option value="perDay">{copy.templates.rowMode.perDay}</option>
            <option value="perWeek">{copy.templates.rowMode.perWeek}</option>
          </select>
        </label>
        <button type="button" className="button button-subtle" onClick={onRemove}>
          {copy.templates.removeItem}
        </button>
      </div>
      <fieldset className="checks checks-inline">
        <legend>{copy.templates.fields.feeds}</legend>
        {FEEDS.map((feed) => (
          <label key={feed} className="check">
            <input type="checkbox" checked={section.feeds.includes(feed)} onChange={() => toggleFeed(feed)} />
            <span>{copy.feed[feed]}</span>
          </label>
        ))}
      </fieldset>
      <FieldList
        legend={copy.templates.fields.columns}
        fields={section.columns}
        onChange={(columns) => onChange({ ...section, columns })}
        addLabel={copy.templates.addColumn}
      />
    </div>
  );
}

function BlockList({ blocks, onChange }: { blocks: TemplateBlock[]; onChange: (blocks: TemplateBlock[]) => void }): ReactNode {
  const update = (index: number, patch: Partial<TemplateBlock>): void =>
    onChange(blocks.map((block, i) => (i === index ? { ...block, ...patch } : block)));
  return (
    <fieldset className="nested">
      <legend>{copy.templates.fields.blocks}</legend>
      {blocks.map((block, index) => (
        <div key={index} className="field-row field-row-tight">
          <label className="field">
            <span>{copy.templates.fields.kind}</span>
            <select
              value={block.kind}
              onChange={(event) => update(index, { kind: event.target.value === "signature" ? "signature" : "comment" })}
            >
              <option value="comment">{copy.templates.blockKind.comment}</option>
              <option value="signature">{copy.templates.blockKind.signature}</option>
            </select>
          </label>
          <label className="field">
            <span>{copy.templates.fields.label}</span>
            <input value={block.label} onChange={(event) => update(index, { label: event.target.value })} />
          </label>
          <label className="field">
            <span>{copy.templates.fields.role}</span>
            <select value={block.role} onChange={(event) => update(index, { role: toRole(event.target.value) })}>
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {copy.templates.role[role]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button button-subtle"
            onClick={() => onChange(blocks.filter((_, i) => i !== index))}
          >
            {copy.templates.removeItem}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="button"
        onClick={() => onChange([...blocks, { kind: "comment", label: "", role: "supervisor" }])}
      >
        {copy.templates.addBlock}
      </button>
    </fieldset>
  );
}
