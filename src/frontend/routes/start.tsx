import { useState, type ReactNode } from "react";
import { addDays, zonedDate } from "../../core/dates";
import type { Template } from "../../core/template";
import type { PersonOption, PickerOption, StartPlacementInput, ViewerContext } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { ErrorState, InlineError } from "../components/error-state";
import { OptionSelect, TimeZoneSelect, WeekdayChecks } from "../components/form-bits";
import { Notice } from "../components/notice";
import { PersonPicker } from "../components/person-picker";
import { Skeleton } from "../components/skeleton";
import { copy } from "../content/copy";
import { useRouter } from "../router";
import { useViewer } from "../viewer";

export function StartRoute(): ReactNode {
  const { viewer, reloadViewer } = useViewer();
  const { navigate } = useRouter();
  const [showForm, setShowForm] = useState(false);
  const practice = useAction();

  const loadPractice = async (): Promise<void> => {
    const result = await practice.run(() => call("loadPractice", {}));
    if (result.ok) {
      reloadViewer();
      navigate(`/review/${encodeURIComponent(result.value.weekId)}`);
    }
  };

  return (
    <div className="page page-start">
      <header className="hero">
        <h1>{copy.start.headline}</h1>
        <p className="hero-lede">{copy.start.lede}</p>
        <div className="hero-actions">
          <button type="button" className="button button-primary button-large" onClick={() => setShowForm(true)}>
            {copy.start.startPlacement}
          </button>
          <button
            type="button"
            className="button button-large"
            onClick={() => void loadPractice()}
            disabled={practice.busy}
          >
            {practice.busy
              ? copy.practice.loading
              : viewer.practicePlacementId
                ? copy.start.openPractice
                : copy.start.loadPractice}
          </button>
        </div>
        <InlineError message={practice.error} />
      </header>
      {showForm ? <StartFormLoader viewer={viewer} /> : null}
    </div>
  );
}

function StartFormLoader({ viewer }: { viewer: ViewerContext }): ReactNode {
  const templates = useCall("listTemplates", {});
  const projects = useCall("listProjects", {});
  const spaces = useCall("listSpaces", {}, { skip: !viewer.confluenceAvailable });
  const suggestion = useCall("suggestSupervisor", {});
  const all = [templates, projects, suggestion, ...(spaces.idle ? [] : [spaces])];
  const failed = all.find((loaded) => loaded.state === "error");
  if (failed) {
    return (
      <ErrorState
        message={failed.error ?? undefined}
        onRetry={() => all.forEach((loaded) => loaded.state === "error" && loaded.reload())}
      />
    );
  }
  if (templates.state !== "ready" || projects.state !== "ready" || suggestion.state !== "ready") {
    return <Skeleton rows={8} />;
  }
  if (!spaces.idle && spaces.state !== "ready") return <Skeleton rows={8} />;
  return (
    <StartForm
      viewer={viewer}
      templates={templates.data}
      projects={projects.data}
      spaces={spaces.state === "ready" ? spaces.data : []}
      suggested={suggestion.data}
    />
  );
}

function StartForm({
  viewer,
  templates,
  projects,
  spaces,
  suggested,
}: {
  viewer: ViewerContext;
  templates: Template[];
  projects: PickerOption[];
  spaces: PickerOption[];
  suggested: PersonOption | null;
}): ReactNode {
  const { navigate } = useRouter();
  const { reloadViewer } = useViewer();
  const action = useAction();
  const today = zonedDate(Date.now(), viewer.timeZone);
  const [traineeIsMe, setTraineeIsMe] = useState(true);
  const [trainee, setTrainee] = useState<PersonOption | null>(null);
  const [supervisor, setSupervisor] = useState<PersonOption | null>(suggested);
  const [coordinator, setCoordinator] = useState<PersonOption | null>(null);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "siwes");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(addDays(today, 7 * 12 - 1));
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [timeZone, setTimeZone] = useState(viewer.timeZone);
  const [jiraProjectKey, setJiraProjectKey] = useState<string | null>(projects[0]?.key ?? null);
  const [confluenceSpaceKey, setConfluenceSpaceKey] = useState<string | null>(spaces[0]?.key ?? null);
  const [department, setDepartment] = useState("");
  const [trainingYear, setTrainingYear] = useState("");
  const [done, setDone] = useState(false);

  const traineeId = traineeIsMe ? viewer.accountId : (trainee?.accountId ?? null);
  const sameSigner = supervisor !== null && traineeId === supervisor.accountId;

  const submit = async (): Promise<void> => {
    if (!supervisor) return action.setError(copy.start.needSupervisor);
    if (sameSigner) return action.setError(copy.start.sameSigner);
    if (endDate <= startDate) return action.setError(copy.start.needDates);
    if (workingDays.length === 0) return action.setError(copy.start.needDays);
    const input: StartPlacementInput = {
      traineeAccountId: traineeIsMe ? null : (trainee?.accountId ?? null),
      supervisorAccountId: supervisor.accountId,
      coordinatorAccountId: coordinator?.accountId ?? null,
      templateId,
      startDate,
      endDate,
      workingDays,
      timeZone,
      jiraProjectKey,
      confluenceSpaceKey: viewer.confluenceAvailable ? confluenceSpaceKey : null,
      department: department.trim(),
      trainingYear: trainingYear.trim(),
    };
    const result = await action.run(() => call("startPlacement", input));
    if (result.ok) {
      setDone(true);
      reloadViewer();
    }
  };

  if (done) {
    return (
      <section className="card">
        <Notice tone="success">{copy.start.success}</Notice>
        <button type="button" className="button button-primary" onClick={() => navigate("/me")}>
          {copy.start.openWeek}
        </button>
      </section>
    );
  }

  return (
    <form
      className="card form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h2>{copy.start.formTitle}</h2>

      <fieldset className="checks">
        <legend>{copy.start.trainee}</legend>
        <label className="check">
          <input type="radio" name="trainee" checked={traineeIsMe} onChange={() => setTraineeIsMe(true)} />
          <span>{copy.start.traineeMe(viewer.displayName)}</span>
        </label>
        <label className="check">
          <input type="radio" name="trainee" checked={!traineeIsMe} onChange={() => setTraineeIsMe(false)} />
          <span>{copy.people.searchPlaceholder}</span>
        </label>
      </fieldset>
      {!traineeIsMe ? <PersonPicker label={copy.start.trainee} value={trainee} onChange={setTrainee} /> : null}

      <PersonPicker
        label={copy.start.supervisor}
        value={supervisor}
        onChange={setSupervisor}
        hint={supervisor && suggested && supervisor.accountId === suggested.accountId ? copy.start.suggested : undefined}
      />
      {sameSigner ? <p className="inline-error">{copy.start.sameSigner}</p> : null}
      <PersonPicker label={copy.start.coordinator} value={coordinator} onChange={setCoordinator} optional />

      <label className="field">
        <span>{copy.start.template}</span>
        <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.title}
            </option>
          ))}
        </select>
      </label>

      <div className="field-row">
        <label className="field">
          <span>{copy.start.startDate}</span>
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
        </label>
        <label className="field">
          <span>{copy.start.endDate}</span>
          <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} required />
        </label>
      </div>

      <WeekdayChecks legend={copy.start.workingDays} value={workingDays} onChange={setWorkingDays} />
      <TimeZoneSelect label={copy.start.timeZone} value={timeZone} onChange={setTimeZone} />

      <div className="field-row">
        <label className="field">
          <span>
            {copy.start.department} <small>({copy.common.optional})</small>
          </span>
          <input value={department} onChange={(event) => setDepartment(event.target.value)} />
        </label>
        <label className="field">
          <span>
            {copy.start.trainingYear} <small>({copy.common.optional})</small>
          </span>
          <input value={trainingYear} onChange={(event) => setTrainingYear(event.target.value)} />
        </label>
      </div>

      <OptionSelect
        label={copy.start.jiraProject}
        value={jiraProjectKey}
        options={projects}
        emptyLabel={copy.start.pickProject}
        onChange={setJiraProjectKey}
      />
      {viewer.confluenceAvailable ? (
        <OptionSelect
          label={copy.start.confluenceSpace}
          value={confluenceSpaceKey}
          options={spaces}
          emptyLabel={copy.start.pickSpace}
          onChange={setConfluenceSpaceKey}
        />
      ) : (
        <p className="field-note">{copy.start.noConfluence}</p>
      )}

      <InlineError message={action.error} />
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={action.busy || sameSigner}>
          {action.busy ? copy.common.saving : copy.start.submit}
        </button>
      </div>
    </form>
  );
}
