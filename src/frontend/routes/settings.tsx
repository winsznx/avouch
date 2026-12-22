import { useState, type ReactNode } from "react";
import type { Template } from "../../core/template";
import type { PersonOption, PickerOption, PlacementSummary, SettingsInput } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { ErrorState, InlineError } from "../components/error-state";
import { OptionSelect, TimeZoneSelect, WeekdayChecks } from "../components/form-bits";
import { Notice } from "../components/notice";
import { PersonPicker } from "../components/person-picker";
import { PracticeBanner } from "../components/practice-banner";
import { Skeleton } from "../components/skeleton";
import { copy } from "../content/copy";
import { slug } from "../format";
import { parseHolidays } from "../parse";
import { downloadBytes } from "../pdf/download";
import { Link, useRouter } from "../router";
import { allPlacements, pickPlacement, useViewer } from "../viewer";

type Settings = PlacementSummary & SettingsInput;

export function SettingsRoute(): ReactNode {
  const { viewer } = useViewer();
  const { query, navigate } = useRouter();
  const placement = pickPlacement(viewer, query.get("placement"));
  const placements = allPlacements(viewer);
  const skip = placement === null;
  const settings = useCall("getSettings", { placementId: placement?.id ?? "" }, { skip });
  const templates = useCall("listTemplates", {}, { skip });
  const projects = useCall("listProjects", {}, { skip });
  const spaces = useCall("listSpaces", {}, { skip: skip || !viewer.confluenceAvailable });
  const loads = [settings, templates, projects, ...(spaces.idle ? [] : [spaces])];
  const failed = loads.find((loaded) => loaded.state === "error");

  let body: ReactNode;
  if (!placement) {
    body = (
      <EmptyState message={copy.settings.noPlacement}>
        <Link to="/start" className="button">
          {copy.start.startPlacement}
        </Link>
      </EmptyState>
    );
  } else if (failed) {
    body = (
      <ErrorState
        message={failed.error ?? undefined}
        onRetry={() => loads.forEach((loaded) => loaded.state === "error" && loaded.reload())}
      />
    );
  } else if (
    settings.state !== "ready" ||
    templates.state !== "ready" ||
    projects.state !== "ready" ||
    (!spaces.idle && spaces.state !== "ready")
  ) {
    body = <Skeleton rows={10} />;
  } else {
    body = (
      <SettingsForm
        key={settings.data.id}
        initial={settings.data}
        templates={templates.data}
        projects={projects.data}
        spaces={spaces.state === "ready" ? spaces.data : []}
        onSaved={settings.setData}
      />
    );
  }

  return (
    <div className="page page-narrow">
      <header className="page-header">
        <h1>{copy.settings.title}</h1>
        {placements.length > 1 && placement ? (
          <label className="field field-inline">
            <span>{copy.settings.placement}</span>
            <select
              value={placement.id}
              onChange={(event) => navigate(`/settings?placement=${encodeURIComponent(event.target.value)}`)}
            >
              {placements.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.traineeName}, {option.startDate}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </header>
      {body}
    </div>
  );
}

function wholeNumber(value: string): number | null {
  const trimmed = value.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

function SettingsForm({
  initial,
  templates,
  projects,
  spaces,
  onSaved,
}: {
  initial: Settings;
  templates: Template[];
  projects: PickerOption[];
  spaces: PickerOption[];
  onSaved: (settings: Settings) => void;
}): ReactNode {
  const { viewer, reloadViewer } = useViewer();
  const { navigate } = useRouter();
  const action = useAction();
  const [startDate, setStartDate] = useState(initial.startDate);
  const [endDate, setEndDate] = useState(initial.endDate);
  const [timeZone, setTimeZone] = useState(initial.timeZone);
  const [workingDays, setWorkingDays] = useState(initial.workingDays);
  const [holidays, setHolidays] = useState(initial.holidays.map((h) => `${h.date} ${h.name}`).join("\n"));
  const [schoolWeekdays, setSchoolWeekdays] = useState(initial.schoolWeekdays);
  const [templateId, setTemplateId] = useState(initial.templateId);
  const [jiraProjectKey, setJiraProjectKey] = useState(initial.jiraProjectKey);
  const [confluenceSpaceKey, setConfluenceSpaceKey] = useState(initial.confluenceSpaceKey);
  const [submissionWindow, setSubmissionWindow] = useState(String(initial.submissionWindowDays));
  const [amendmentWindow, setAmendmentWindow] = useState(String(initial.amendmentWindowDays));
  const [nudgeHour, setNudgeHour] = useState(String(initial.nudgeHour));
  const [reminderGap, setReminderGap] = useState(String(initial.reminderGapHours));
  const [supervisor, setSupervisor] = useState<PersonOption | null>({
    accountId: initial.supervisorAccountId,
    displayName: initial.supervisorName,
  });
  const [coordinator, setCoordinator] = useState<PersonOption | null>(
    initial.coordinatorAccountId
      ? { accountId: initial.coordinatorAccountId, displayName: initial.coordinatorName ?? initial.coordinatorAccountId }
      : null,
  );
  const [saved, setSaved] = useState(false);

  const save = async (): Promise<void> => {
    setSaved(false);
    const parsed = parseHolidays(holidays);
    if (parsed.bad) return action.setError(copy.settings.badHoliday(parsed.bad));
    const numbers = [submissionWindow, amendmentWindow, nudgeHour, reminderGap].map(wholeNumber);
    const [submissionWindowDays, amendmentWindowDays, hour, gap] = numbers;
    if (submissionWindowDays == null || amendmentWindowDays == null || hour == null || gap == null) {
      return action.setError(copy.settings.badNumber);
    }
    if (!supervisor) return action.setError(copy.start.needSupervisor);
    if (supervisor.accountId === initial.traineeAccountId) return action.setError(copy.start.sameSigner);
    if (endDate <= startDate) return action.setError(copy.start.needDates);
    const input: SettingsInput = {
      placementId: initial.id,
      startDate,
      endDate,
      timeZone,
      workingDays,
      holidays: parsed.holidays,
      schoolWeekdays,
      templateId,
      jiraProjectKey,
      confluenceSpaceKey,
      submissionWindowDays,
      amendmentWindowDays,
      nudgeHour: hour,
      reminderGapHours: gap,
      supervisorAccountId: supervisor.accountId,
      coordinatorAccountId: coordinator?.accountId ?? null,
    };
    const result = await action.run(() => call("saveSettings", input));
    if (result.ok) {
      onSaved(result.value);
      setSaved(true);
      reloadViewer();
    }
  };

  return (
    <>
      <PracticeBanner show={initial.practice} />
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset className="card">
          <legend>{copy.settings.placement}</legend>
          <div className="field-row">
            <label className="field">
              <span>{copy.settings.startDate}</span>
              <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </label>
            <label className="field">
              <span>{copy.settings.endDate}</span>
              <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
            </label>
          </div>
          <TimeZoneSelect label={copy.settings.timeZone} value={timeZone} onChange={setTimeZone} />
          <WeekdayChecks legend={copy.settings.workingDays} value={workingDays} onChange={setWorkingDays} />
          <label className="field">
            <span>{copy.settings.holidays}</span>
            <textarea value={holidays} onChange={(event) => setHolidays(event.target.value)} rows={4} />
            <small>{copy.settings.holidaysHelp}</small>
          </label>
          <WeekdayChecks legend={copy.settings.schoolDays} value={schoolWeekdays} onChange={setSchoolWeekdays} />
          <label className="field">
            <span>{copy.settings.template}</span>
            <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.title}
                </option>
              ))}
            </select>
          </label>
          <OptionSelect
            label={copy.settings.reviewProject}
            value={jiraProjectKey}
            options={projects}
            emptyLabel={copy.start.pickProject}
            onChange={setJiraProjectKey}
          />
          {viewer.confluenceAvailable ? (
            <OptionSelect
              label={copy.settings.space}
              value={confluenceSpaceKey}
              options={spaces}
              emptyLabel={copy.start.pickSpace}
              onChange={setConfluenceSpaceKey}
            />
          ) : (
            <p className="field-note">{copy.start.noConfluence}</p>
          )}
        </fieldset>

        <fieldset className="card">
          <legend>{copy.settings.windows}</legend>
          <div className="field-row">
            <label className="field">
              <span>{copy.settings.submissionWindow}</span>
              <input inputMode="numeric" value={submissionWindow} onChange={(event) => setSubmissionWindow(event.target.value)} />
            </label>
            <label className="field">
              <span>{copy.settings.amendmentWindow}</span>
              <input inputMode="numeric" value={amendmentWindow} onChange={(event) => setAmendmentWindow(event.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="card">
          <legend>{copy.settings.nudges}</legend>
          <div className="field-row">
            <label className="field">
              <span>{copy.settings.nudgeHour}</span>
              <input inputMode="numeric" value={nudgeHour} onChange={(event) => setNudgeHour(event.target.value)} />
            </label>
            <label className="field">
              <span>{copy.settings.reminderGap}</span>
              <input inputMode="numeric" value={reminderGap} onChange={(event) => setReminderGap(event.target.value)} />
            </label>
          </div>
        </fieldset>

        <fieldset className="card">
          <legend>{copy.settings.roles}</legend>
          <PersonPicker label={copy.settings.supervisor} value={supervisor} onChange={setSupervisor} />
          <PersonPicker label={copy.settings.coordinator} value={coordinator} onChange={setCoordinator} optional />
        </fieldset>

        {saved ? <Notice tone="success">{copy.settings.saved}</Notice> : null}
        <InlineError message={action.error} />
        <div className="form-actions">
          <button type="submit" className="button button-primary" disabled={action.busy}>
            {action.busy ? copy.common.saving : copy.settings.save}
          </button>
        </div>
      </form>

      <DataSection placement={initial} onDeleted={() => navigate("/")} />
    </>
  );
}

function DataSection({ placement, onDeleted }: { placement: Settings; onDeleted: () => void }): ReactNode {
  const { reloadViewer } = useViewer();
  const action = useAction();
  const [confirm, setConfirm] = useState<"delete" | "practice" | null>(null);
  const [typed, setTyped] = useState("");
  const [drill, setDrill] = useState<{ code: string; tampered: boolean } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const exportLogbook = async (): Promise<void> => {
    const result = await action.run(() => call("exportLogbook", { placementId: placement.id }));
    if (result.ok) {
      downloadBytes(result.value.json, `avouch-${slug(placement.traineeName)}-logbook.json`, "application/json");
    }
  };

  const remove = async (): Promise<void> => {
    if (typed.trim() !== placement.traineeName) return action.setError(copy.settings.deleteMismatch);
    const result = await action.run(() =>
      call("deletePlacement", { placementId: placement.id, confirmName: typed.trim() }),
    );
    if (result.ok) {
      setConfirm(null);
      reloadViewer();
      onDeleted();
    }
  };

  const removePractice = async (): Promise<void> => {
    const result = await action.run(() => call("removePractice", { deleteIssues: true }));
    if (result.ok) {
      setConfirm(null);
      setMessage(copy.practice.removed(result.value.removedRows, result.value.removedIssues));
      reloadViewer();
    }
  };

  const runDrill = async (restore: boolean): Promise<void> => {
    const result = await action.run(() => call("integrityDrill", { placementId: placement.id, restore }));
    if (result.ok) setDrill({ code: result.value.code, tampered: result.value.tampered });
  };

  return (
    <section className="card form">
      <h2>{copy.settings.data}</h2>
      {message ? <Notice tone="success">{message}</Notice> : null}
      <InlineError message={confirm ? null : action.error} />
      <div className="form-actions form-actions-start">
        <button type="button" className="button" onClick={() => void exportLogbook()} disabled={action.busy}>
          {copy.settings.exportLogbook}
        </button>
        <button
          type="button"
          className="button button-danger-subtle"
          onClick={() => {
            action.setError(null);
            setTyped("");
            setConfirm("delete");
          }}
          disabled={action.busy}
        >
          {copy.settings.deletePlacement}
        </button>
        <button
          type="button"
          className="button button-danger-subtle"
          onClick={() => setConfirm("practice")}
          disabled={action.busy}
        >
          {copy.settings.removePractice}
        </button>
      </div>

      {placement.practice ? (
        <div className="drill">
          <h3>{copy.settings.drill}</h3>
          <p>{copy.settings.drillHelp}</p>
          {drill ? (
            <Notice tone={drill.tampered ? "warning" : "success"}>
              {drill.tampered ? copy.settings.drillDone(drill.code) : copy.settings.restored(drill.code)}{" "}
              <Link to={`/verify?code=${encodeURIComponent(drill.code)}`}>{copy.settings.checkCode}</Link>
            </Notice>
          ) : null}
          <div className="form-actions form-actions-start">
            <button type="button" className="button" onClick={() => void runDrill(false)} disabled={action.busy}>
              {copy.settings.runDrill}
            </button>
            <button type="button" className="button" onClick={() => void runDrill(true)} disabled={action.busy}>
              {copy.settings.restore}
            </button>
          </div>
        </div>
      ) : null}

      {confirm === "delete" ? (
        <ConfirmDialog
          message={copy.settings.deleteHelp(placement.traineeName)}
          confirmLabel={copy.settings.deletePlacement}
          tone="danger"
          busy={action.busy}
          error={action.error}
          onConfirm={() => void remove()}
          onCancel={() => setConfirm(null)}
        >
          <label className="field">
            <span>{copy.settings.deleteField}</span>
            <input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
          </label>
        </ConfirmDialog>
      ) : null}
      {confirm === "practice" ? (
        <ConfirmDialog
          message={copy.practice.removeConfirm}
          confirmLabel={copy.practice.remove}
          tone="danger"
          busy={action.busy}
          error={action.error}
          onConfirm={() => void removePractice()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}
    </section>
  );
}
