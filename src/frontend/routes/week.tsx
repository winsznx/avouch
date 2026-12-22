import { rovo } from "@forge/bridge";
import { useMemo, useState, type ReactNode } from "react";
import { longDate } from "../../core/dates";
import { layoutWeek } from "../../core/print";
import type { Day, Feed, Line, OffDayType, Proposal } from "../../core/types";
import type { WeekView } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { Chip, type ChipTone } from "../components/chip";
import { ConfirmDialog } from "../components/confirm-dialog";
import { InlineError } from "../components/error-state";
import { EvidenceRefLabel } from "../components/evidence-ref";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { PracticeBanner } from "../components/practice-banner";
import { PrintPreview } from "../components/print-preview";
import { copy } from "../content/copy";
import { hours, longRange, parseHours } from "../format";
import { downloadWeekPdf } from "../pdf/download";
import { Link, useRouter } from "../router";

const FEEDS: Feed[] = ["work", "instruction", "school", "offJob"];

function toFeed(value: string): Feed {
  return FEEDS.find((feed) => feed === value) ?? "work";
}

function toOffDay(value: string): OffDayType | null {
  return copy.offDayOrder.find((type) => type === value) ?? null;
}

const KIND_TONE: Record<Line["kind"], ChipTone> = {
  evidence: "evidence",
  manual: "manual",
  reworded: "reworded",
};

export function statusTone(status: WeekView["week"]["status"]): ChipTone {
  switch (status) {
    case "signed":
    case "locked":
      return "success";
    case "returned":
      return "danger";
    case "submitted":
      return "info";
    case "closed":
      return "warning";
    case "draft":
      return "neutral";
  }
}

export async function openRovo(prompt: string): Promise<boolean> {
  try {
    if (!(await rovo.isEnabled())) return false;
    await rovo.open({ type: "forge", agentKey: "avouch-assistant", agentName: "Avouch logbook assistant", prompt });
    return true;
  } catch {
    return false;
  }
}

export function WeekRoute({ weekId }: { weekId: string }): ReactNode {
  const loaded = useCall("getWeek", { weekId });
  return (
    <LoadState loaded={loaded} rows={10} label={copy.editor.loading}>
      {(view) => <WeekEditor view={view} onView={loaded.setData} />}
    </LoadState>
  );
}

interface EditorContext {
  view: WeekView;
  readOnly: boolean;
  busy: boolean;
  mutate: (fn: () => Promise<WeekView>) => Promise<boolean>;
}

type Panel = { kind: "edit" | "tag"; lineId: string } | { kind: "add"; date: string } | null;

function WeekEditor({ view, onView }: { view: WeekView; onView: (view: WeekView) => void }): ReactNode {
  const { navigate } = useRouter();
  const action = useAction();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [panel, setPanel] = useState<Panel>(null);
  const [confirm, setConfirm] = useState<"submit" | "amend" | "withdraw" | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(() => window.matchMedia("(min-width: 1100px)").matches);
  const { week, placement, template } = view;
  const readOnly = view.readOnly;
  const weekId = week.id;

  const mutate = async (fn: () => Promise<WeekView>): Promise<boolean> => {
    setFlash(null);
    const result = await action.run(fn);
    if (result.ok) onView(result.value);
    return result.ok;
  };

  const ctx: EditorContext = { view, readOnly, busy: action.busy, mutate };

  const model = useMemo(
    () =>
      layoutWeek({
        week: view.week,
        days: view.days,
        placement: view.placement,
        template: view.template,
        objectives: view.objectives,
        visitComment: null,
        verifyUrl: null,
      }),
    [view],
  );

  const pending = view.proposals.filter((proposal) => proposal.status === "pending");
  const evidenceLines = week.lines.filter((line) => line.evidence.length > 0).length;
  const selectedIds = week.lines.filter((line) => selected.has(line.id)).map((line) => line.id);

  const toggle = (lineId: string): void => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
  };

  const merge = async (): Promise<void> => {
    const ok = await mutate(() => call("mergeLines", { weekId, lineIds: selectedIds }));
    if (ok) setSelected(new Set());
  };

  const refresh = (): void => {
    void mutate(() => call("refreshWeek", { weekId }));
  };

  const ask = async (): Promise<void> => {
    setFlash(null);
    const opened = await openRovo(copy.editor.rovoPrompt);
    if (!opened) setFlash(copy.editor.rovoMissing);
  };

  const submit = async (): Promise<void> => {
    const ok = await mutate(() => call("submitWeek", { weekId }));
    if (ok) {
      setConfirm(null);
      setFlash(copy.editor.submitted(placement.supervisorName));
    }
  };

  const withdraw = async (): Promise<void> => {
    const ok = await mutate(() => call("withdrawWeek", { weekId }));
    if (ok) {
      setConfirm(null);
      setFlash(copy.editor.withdrawn);
    }
  };

  const amend = async (): Promise<void> => {
    const result = await action.run(() => call("requestAmendment", { weekId }));
    if (result.ok) {
      setConfirm(null);
      navigate(`/me/week/${encodeURIComponent(result.value.weekId)}`);
    }
  };

  const download = async (): Promise<void> => {
    await action.run(async () => {
      const printable = await call("getPrintableWeek", { weekId });
      await downloadWeekPdf(printable);
    });
  };

  const isTrainee = view.viewerRole === "trainee";
  const canSubmit = !readOnly && isTrainee && (week.status === "draft" || week.status === "returned");

  return (
    <div className="editor">
      <div className="editor-main">
        <PracticeBanner show={placement.practice} />
        <header className="page-header">
          <p className="page-kicker">
            <Link to="/me">{placement.traineeName}</Link>
          </p>
          <h1>{copy.editor.weekTitle(week.weekIndex, week.version)}</h1>
          <p className="page-sub">{longRange(week.weekStart, week.weekEnd)}</p>
          <div className="page-meta">
            <Chip tone={statusTone(week.status)}>{copy.status[week.status]}</Chip>
            <span>{copy.editor.templateLabel(template.title)}</span>
            <span>{copy.editor.lineCount(week.lines.length)}</span>
            <Link to={`/me/week/${encodeURIComponent(weekId)}/evidence`}>{copy.editor.evidence}</Link>
          </div>
        </header>

        <div className="notices">
          {view.notice ? <Notice>{view.notice}</Notice> : null}
          {view.sourceErrors.includes("confluence") ? <Notice tone="warning">{copy.editor.sourceDown}</Notice> : null}
          {view.sourceErrors.includes("jira") ? <Notice tone="warning">{copy.editor.jiraDown}</Notice> : null}
          {week.status === "returned" && week.returnComment ? (
            <Notice tone="danger">{copy.editor.returned(week.returnedBy ?? placement.supervisorName, week.returnComment)}</Notice>
          ) : null}
          {readOnly && view.readOnlyReason ? <Notice>{view.readOnlyReason}</Notice> : null}
          {week.code && week.signerName ? (
            <Notice tone="success">
              {copy.editor.signedNote(week.signerName, week.code)}{" "}
              <Link to={`/verify?code=${encodeURIComponent(week.code)}`}>{copy.review.verifyLink}</Link>
            </Notice>
          ) : null}
          {week.reopenReason ? <Notice>{copy.editor.reopenNote(week.reopenReason)}</Notice> : null}
        </div>

        {evidenceLines === 0 && !placement.practice && !readOnly && isTrainee ? (
          <PracticeItems weekId={weekId} mutate={mutate} busy={action.busy} />
        ) : null}

        <div className="days">
          {(week.signedDays ?? view.days).map((day) => (
            <DayBlock
              key={day.date}
              day={day}
              ctx={ctx}
              lines={week.lines.filter((line) => line.date === day.date)}
              proposals={pending.filter((proposal) => proposal.date === day.date)}
              selected={selected}
              onToggle={toggle}
              panel={panel}
              setPanel={setPanel}
            />
          ))}
        </div>
      </div>

      <aside className={previewOpen ? "editor-preview editor-preview-open" : "editor-preview"}>
        <button
          type="button"
          className="button button-subtle preview-toggle"
          aria-expanded={previewOpen}
          onClick={() => setPreviewOpen((open) => !open)}
        >
          {previewOpen ? copy.editor.hidePreview : copy.editor.showPreview}
        </button>
        {previewOpen ? (
          <div className="preview-body">
            <h2 className="visually-hidden">{copy.editor.preview}</h2>
            <PrintPreview model={model} />
          </div>
        ) : null}
      </aside>

      <div className="bottom-bar" role="region" aria-label={copy.editor.actions}>
        <div className="bottom-bar-status" aria-live="polite">
          {flash ? <span>{flash}</span> : null}
          <InlineError message={confirm ? null : action.error} />
        </div>
        <div className="bottom-bar-actions">
          {!readOnly && selectedIds.length >= 2 ? (
            <button type="button" className="button" onClick={() => void merge()} disabled={action.busy}>
              {copy.editor.merge(selectedIds.length)}
            </button>
          ) : null}
          {!readOnly ? (
            <button type="button" className="button" onClick={refresh} disabled={action.busy}>
              {copy.editor.refresh}
            </button>
          ) : null}
          {!readOnly && isTrainee ? (
            <button type="button" className="button" onClick={() => void ask()}>
              {copy.editor.askAvouch}
            </button>
          ) : null}
          <button type="button" className="button" onClick={() => void download()} disabled={action.busy}>
            {copy.common.downloadPdf}
          </button>
          {isTrainee && week.status === "submitted" ? (
            <button type="button" className="button" onClick={() => setConfirm("withdraw")} disabled={action.busy}>
              {copy.editor.withdraw}
            </button>
          ) : null}
          {isTrainee && week.status === "signed" && !week.supersededBy ? (
            <button type="button" className="button" onClick={() => setConfirm("amend")} disabled={action.busy}>
              {copy.editor.amend}
            </button>
          ) : null}
          {canSubmit ? (
            <button
              type="button"
              className="button button-primary"
              onClick={() => setConfirm("submit")}
              disabled={action.busy}
            >
              {copy.editor.submit}
            </button>
          ) : null}
        </div>
      </div>

      {confirm === "submit" ? (
        <ConfirmDialog
          message={copy.editor.submitConfirm(week.weekIndex, placement.supervisorName)}
          confirmLabel={copy.editor.send}
          busy={action.busy}
          error={action.error}
          onConfirm={() => void submit()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      {confirm === "withdraw" ? (
        <ConfirmDialog
          message={copy.editor.withdrawConfirm(week.weekIndex, placement.supervisorName)}
          confirmLabel={copy.editor.withdraw}
          busy={action.busy}
          error={action.error}
          onConfirm={() => void withdraw()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
      {confirm === "amend" ? (
        <ConfirmDialog
          message={copy.editor.amendHelp}
          confirmLabel={copy.editor.amend}
          busy={action.busy}
          error={action.error}
          onConfirm={() => void amend()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
    </div>
  );
}

function DayBlock({
  day,
  ctx,
  lines,
  proposals,
  selected,
  onToggle,
  panel,
  setPanel,
}: {
  day: Day;
  ctx: EditorContext;
  lines: Line[];
  proposals: Proposal[];
  selected: ReadonlySet<string>;
  onToggle: (lineId: string) => void;
  panel: Panel;
  setPanel: (panel: Panel) => void;
}): ReactNode {
  const { view, readOnly, busy, mutate } = ctx;
  const weekId = view.week.id;
  const override = view.week.dayOverrides[day.date] ?? "";
  const dayLabel = longDate(day.date);
  const isOff = day.type !== "worked" && day.type !== "blank";
  const dayProposals = proposals.filter((proposal) => proposal.lineId === null);
  const adding = panel?.kind === "add" && panel.date === day.date;

  const setType = (value: string): void => {
    void mutate(() => call("setDayType", { weekId, date: day.date, type: toOffDay(value) }));
  };

  return (
    <section className="day" aria-label={dayLabel}>
      <header className="day-header">
        <h2>{dayLabel}</h2>
        {isOff ? <Chip tone="warning">{copy.dayType[day.type]}</Chip> : null}
        {!readOnly ? (
          <label className="day-type">
            <span className="visually-hidden">{copy.editor.dayActionFor(dayLabel)}</span>
            <select value={override} onChange={(event) => setType(event.target.value)} disabled={busy}>
              <option value="">{copy.editor.clearDay}</option>
              {copy.offDayOrder.map((type) => (
                <option key={type} value={type}>
                  {copy.dayType[type]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </header>

      {lines.length === 0 && day.type === "blank" && day.blankReason ? (
        <p className="blank-reason">{day.blankReason}</p>
      ) : null}

      {lines.length > 0 ? (
        <ul className="lines">
          {lines.map((line) => (
            <LineRow
              key={line.id}
              line={line}
              ctx={ctx}
              proposals={proposals.filter((proposal) => proposal.lineId === line.id)}
              selected={selected.has(line.id)}
              onToggle={() => onToggle(line.id)}
              panel={panel}
              setPanel={setPanel}
            />
          ))}
        </ul>
      ) : null}

      {dayProposals.map((proposal) => (
        <ProposalCard key={proposal.id} proposal={proposal} ctx={ctx} />
      ))}

      {!readOnly ? (
        adding ? (
          <ManualLineForm date={day.date} ctx={ctx} onDone={() => setPanel(null)} />
        ) : (
          <button
            type="button"
            className="button button-subtle add-offline"
            onClick={() => setPanel({ kind: "add", date: day.date })}
          >
            {copy.editor.addOffline}
          </button>
        )
      ) : null}
    </section>
  );
}

function LineRow({
  line,
  ctx,
  proposals,
  selected,
  onToggle,
  panel,
  setPanel,
}: {
  line: Line;
  ctx: EditorContext;
  proposals: Proposal[];
  selected: boolean;
  onToggle: () => void;
  panel: Panel;
  setPanel: (panel: Panel) => void;
}): ReactNode {
  const { view, readOnly, busy, mutate } = ctx;
  const weekId = view.week.id;
  const lineId = line.id;
  const editing = panel?.kind === "edit" && panel.lineId === lineId;
  const tagging = panel?.kind === "tag" && panel.lineId === lineId;

  return (
    <li className={line.vanished ? "line line-vanished" : "line"}>
      <div className="line-main">
        {!readOnly ? (
          <input
            type="checkbox"
            className="line-select"
            checked={selected}
            onChange={onToggle}
            aria-label={copy.editor.select(line.text)}
          />
        ) : null}
        <div className="line-body">
          <p className="line-text">{line.text}</p>
          <div className="line-meta">
            <Chip tone={KIND_TONE[line.kind]}>{copy.kind[line.kind]}</Chip>
            {line.hoursSeconds !== null ? (
              <span className="line-hours">
                {copy.common.hoursUnit(hours(line.hoursSeconds))}
                {line.hoursManual ? ` ${copy.common.manual}` : ""}
              </span>
            ) : null}
            {line.feed !== "work" ? <Chip>{copy.feed[line.feed]}</Chip> : null}
            {line.objectiveCodes.map((code) => (
              <Chip key={code} tone="info">
                {code}
              </Chip>
            ))}
            {line.vanished ? <Chip tone="warning">{copy.editor.vanished}</Chip> : null}
          </div>
          {line.evidence.length > 0 ? (
            <ul className="line-evidence">
              {line.evidence.map((ref) => (
                <li key={ref.id}>
                  <EvidenceRefLabel evidence={ref} timeZone={view.placement.timeZone} practice={view.placement.practice} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      {!readOnly ? (
        <div className="line-actions">
          <button
            type="button"
            className="button button-subtle"
            onClick={() => setPanel(editing ? null : { kind: "edit", lineId })}
            aria-expanded={editing}
          >
            {copy.editor.edit}
          </button>
          <button
            type="button"
            className="button button-subtle"
            onClick={() => setPanel(tagging ? null : { kind: "tag", lineId })}
            aria-expanded={tagging}
          >
            {copy.editor.tag}
          </button>
          <label className="line-feed">
            <span className="visually-hidden">{copy.editor.feedLabel}</span>
            <select
              value={line.feed}
              disabled={busy}
              onChange={(event) =>
                void mutate(() => call("setLineFeed", { weekId, lineId, feed: toFeed(event.target.value) }))
              }
            >
              {FEEDS.map((feed) => (
                <option key={feed} value={feed}>
                  {copy.feed[feed]}
                </option>
              ))}
            </select>
          </label>
          {line.edited || line.kind === "reworded" ? (
            <button
              type="button"
              className="button button-subtle"
              disabled={busy}
              onClick={() => void mutate(() => call("revertLine", { weekId, lineId }))}
            >
              {copy.editor.undo}
            </button>
          ) : null}
          {line.kind === "manual" && line.evidence.length === 0 ? (
            <button
              type="button"
              className="button button-subtle"
              disabled={busy}
              onClick={() => void mutate(() => call("removeLine", { weekId, lineId }))}
            >
              {copy.editor.removeLine}
            </button>
          ) : (
            <button
              type="button"
              className="button button-subtle"
              disabled={busy}
              onClick={() => void mutate(() => call("excludeLine", { weekId, lineId }))}
            >
              {copy.editor.exclude}
            </button>
          )}
        </div>
      ) : null}

      {editing ? <LineEditForm line={line} ctx={ctx} onDone={() => setPanel(null)} /> : null}
      {tagging ? <TagForm line={line} ctx={ctx} onDone={() => setPanel(null)} /> : null}
      {proposals.map((proposal) => (
        <ProposalCard key={proposal.id} proposal={proposal} ctx={ctx} />
      ))}
    </li>
  );
}

function LineEditForm({ line, ctx, onDone }: { line: Line; ctx: EditorContext; onDone: () => void }): ReactNode {
  const [text, setText] = useState(line.text);
  const [hoursText, setHoursText] = useState(line.hoursSeconds === null ? "" : hours(line.hoursSeconds));
  const [error, setError] = useState<string | null>(null);

  const save = async (): Promise<void> => {
    const parsed = parseHours(hoursText);
    if (text.trim() === "") return setError(copy.editor.needText);
    if (parsed === "invalid") return setError(copy.editor.badHours);
    setError(null);
    const ok = await ctx.mutate(() =>
      call("editLine", { weekId: ctx.view.week.id, lineId: line.id, text: text.trim(), hoursSeconds: parsed }),
    );
    if (ok) onDone();
  };

  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="field">
        <span>{copy.editor.editText}</span>
        <textarea value={text} onChange={(event) => setText(event.target.value)} rows={3} />
      </label>
      <label className="field field-narrow">
        <span>{copy.editor.editHours}</span>
        <input inputMode="decimal" value={hoursText} onChange={(event) => setHoursText(event.target.value)} />
        <small>{copy.editor.hoursHelp}</small>
      </label>
      <InlineError message={error} />
      <div className="form-actions">
        <button type="button" className="button" onClick={onDone}>
          {copy.common.cancel}
        </button>
        <button type="submit" className="button button-primary" disabled={ctx.busy}>
          {copy.editor.saveLine}
        </button>
      </div>
    </form>
  );
}

function TagForm({ line, ctx, onDone }: { line: Line; ctx: EditorContext; onDone: () => void }): ReactNode {
  const [codes, setCodes] = useState<ReadonlySet<string>>(new Set(line.objectiveCodes));
  const objectives = ctx.view.objectives.filter((objective) => !objective.retired || codes.has(objective.code));

  const save = async (): Promise<void> => {
    const ok = await ctx.mutate(() =>
      call("tagLine", { weekId: ctx.view.week.id, lineId: line.id, objectiveCodes: [...codes] }),
    );
    if (ok) onDone();
  };

  if (objectives.length === 0) {
    return <p className="inline-form muted">{copy.editor.noObjectives}</p>;
  }

  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset className="checks">
        <legend>{copy.editor.tagTitle}</legend>
        {objectives.map((objective) => (
          <label key={objective.id} className="check">
            <input
              type="checkbox"
              checked={codes.has(objective.code)}
              onChange={() =>
                setCodes((current) => {
                  const next = new Set(current);
                  if (next.has(objective.code)) next.delete(objective.code);
                  else next.add(objective.code);
                  return next;
                })
              }
            />
            <span>
              <strong>{objective.code}</strong> {objective.title}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="form-actions">
        <button type="button" className="button" onClick={onDone}>
          {copy.common.cancel}
        </button>
        <button type="submit" className="button button-primary" disabled={ctx.busy}>
          {copy.editor.saveTags}
        </button>
      </div>
    </form>
  );
}

function ManualLineForm({ date, ctx, onDone }: { date: string; ctx: EditorContext; onDone: () => void }): ReactNode {
  const [text, setText] = useState("");
  const [hoursText, setHoursText] = useState("");
  const [feed, setFeed] = useState<Feed>("work");
  const [error, setError] = useState<string | null>(null);

  const save = async (): Promise<void> => {
    const parsed = parseHours(hoursText);
    if (text.trim() === "") return setError(copy.editor.needText);
    if (parsed === "invalid") return setError(copy.editor.badHours);
    setError(null);
    const ok = await ctx.mutate(() =>
      call("addManualLine", { weekId: ctx.view.week.id, date, text: text.trim(), hoursSeconds: parsed, feed }),
    );
    if (ok) onDone();
  };

  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="field">
        <span>{copy.editor.offlineText}</span>
        <textarea value={text} onChange={(event) => setText(event.target.value)} rows={2} autoFocus />
      </label>
      <div className="field-row">
        <label className="field field-narrow">
          <span>
            {copy.editor.offlineHours} <small>({copy.common.optional})</small>
          </span>
          <input inputMode="decimal" value={hoursText} onChange={(event) => setHoursText(event.target.value)} />
        </label>
        <label className="field field-narrow">
          <span>{copy.editor.offlineFeed}</span>
          <select value={feed} onChange={(event) => setFeed(toFeed(event.target.value))}>
            {FEEDS.map((option) => (
              <option key={option} value={option}>
                {copy.feed[option]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <InlineError message={error} />
      <div className="form-actions">
        <button type="button" className="button" onClick={onDone}>
          {copy.common.cancel}
        </button>
        <button type="submit" className="button button-primary" disabled={ctx.busy}>
          {copy.editor.addLine}
        </button>
      </div>
    </form>
  );
}

function ProposalCard({ proposal, ctx }: { proposal: Proposal; ctx: EditorContext }): ReactNode {
  const decide = (accept: boolean): void => {
    void ctx.mutate(() => call("decideProposal", { proposalId: proposal.id, accept }));
  };
  return (
    <div className="proposal">
      <p className="proposal-label">{copy.editor.proposal}</p>
      <p className="proposal-text">{proposal.text}</p>
      {proposal.hoursSeconds !== null || proposal.evidence.length > 0 ? (
        <div className="line-meta">
          {proposal.hoursSeconds !== null ? (
            <span className="line-hours">{copy.common.hoursUnit(hours(proposal.hoursSeconds))}</span>
          ) : null}
          {proposal.evidence.map((ref) => (
            <EvidenceRefLabel
              key={ref.id}
              evidence={ref}
              timeZone={ctx.view.placement.timeZone}
              practice={ctx.view.placement.practice}
            />
          ))}
        </div>
      ) : null}
      {!ctx.readOnly ? (
        <div className="form-actions">
          <button type="button" className="button" onClick={() => decide(false)} disabled={ctx.busy}>
            {copy.editor.reject}
          </button>
          <button type="button" className="button button-primary" onClick={() => decide(true)} disabled={ctx.busy}>
            {copy.editor.accept}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function PracticeItems({
  weekId,
  mutate,
  busy,
}: {
  weekId: string;
  mutate: (fn: () => Promise<WeekView>) => Promise<boolean>;
  busy: boolean;
}): ReactNode {
  const projects = useCall("listProjects", {});
  const [projectKey, setProjectKey] = useState("");
  return (
    <section className="card practice-items">
      <p>{copy.editor.practiceItemsHelp}</p>
      <LoadState loaded={projects} rows={1}>
        {(options) => {
          const chosen = projectKey || options[0]?.key || "";
          return (
            <form
              className="field-row"
              onSubmit={(event) => {
                event.preventDefault();
                if (chosen) void mutate(() => call("createPracticeItems", { weekId, projectKey: chosen }));
              }}
            >
              <label className="field field-narrow">
                <span>{copy.editor.practiceProject}</span>
                <select value={chosen} onChange={(event) => setProjectKey(event.target.value)}>
                  {options.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.name} ({option.key})
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="button button-primary" disabled={busy || chosen === ""}>
                {busy ? copy.editor.creatingItems : copy.editor.practiceItems}
              </button>
            </form>
          );
        }}
      </LoadState>
    </section>
  );
}
