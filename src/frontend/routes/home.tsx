import type { ReactNode } from "react";
import type { HomeView, WeekCell, WeekLabel } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { Chip, type ChipTone } from "../components/chip";
import { EmptyState } from "../components/empty-state";
import { InlineError } from "../components/error-state";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { PracticeBanner } from "../components/practice-banner";
import { copy } from "../content/copy";
import { hours, weekRange } from "../format";
import { Link, useRouter } from "../router";
import { useViewer } from "../viewer";

export const LABEL_TONE: Record<WeekLabel, ChipTone> = {
  Draft: "neutral",
  Submitted: "info",
  Returned: "danger",
  Signed: "success",
  Locked: "success",
  Late: "warning",
  Missing: "danger",
  Leave: "neutral",
  Upcoming: "neutral",
  "Not started": "neutral",
};

export function HomeRoute(): ReactNode {
  const { viewer } = useViewer();
  const { query, navigate } = useRouter();
  const requested = query.get("placement");
  const home = useCall("getHome", { placementId: requested });
  const placements = viewer.traineeOf;
  return (
    <div className="page">
      <header className="page-header">
        <h1>{copy.home.title}</h1>
        {placements.length > 1 ? (
          <label className="field field-inline">
            <span>{copy.home.switcher}</span>
            <select
              value={requested ?? (home.state === "ready" ? (home.data.placement?.id ?? "") : "")}
              onChange={(event) => navigate(`/me?placement=${encodeURIComponent(event.target.value)}`)}
            >
              {placements.map((placement) => (
                <option key={placement.id} value={placement.id}>
                  {copy.home.placementOption(placement.supervisorName, placement.startDate)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </header>
      <LoadState loaded={home} rows={6}>
        {(data) => <Home data={data} />}
      </LoadState>
    </div>
  );
}

function Home({ data }: { data: HomeView }): ReactNode {
  const { navigate } = useRouter();
  const action = useAction();
  const { placement, thisWeek, counters } = data;

  if (!placement) {
    return (
      <EmptyState message={copy.home.empty}>
        <Link to="/start" className="button button-primary">
          {copy.start.startPlacement}
        </Link>
        <Link to="/practice" className="button">
          {copy.start.loadPractice}
        </Link>
      </EmptyState>
    );
  }

  const openWeek = (weekId: string): void => navigate(`/me/week/${encodeURIComponent(weekId)}`);

  const build = async (weekIndex: number): Promise<void> => {
    const result = await action.run(() => call("buildWeek", { placementId: placement.id, weekIndex }));
    if (result.ok) openWeek(result.value.weekId);
  };

  const thisWeekButton = (): ReactNode => {
    if (!thisWeek) return null;
    const { action: next, weekId } = thisWeek;
    if (next === "build" || (weekId === null && (next === "continue" || next === "fix"))) {
      return (
        <button
          type="button"
          className="button button-primary"
          onClick={() => void build(thisWeek.weekIndex)}
          disabled={action.busy}
        >
          {action.busy ? copy.home.building : copy.home.actions.build}
        </button>
      );
    }
    if ((next === "continue" || next === "fix" || next === "view") && weekId) {
      return (
        <button type="button" className="button button-primary" onClick={() => openWeek(weekId)}>
          {copy.home.actions[next]}
        </button>
      );
    }
    return null;
  };

  return (
    <>
      <PracticeBanner show={placement.practice} />
      {data.ended ? (
        <Notice tone="success">
          {copy.home.ended} <Link to="/me/report">{copy.home.report}</Link>
        </Notice>
      ) : null}

      {thisWeek ? (
        <section className="card this-week">
          <p className="card-kicker">{copy.home.thisWeek}</p>
          <h2>
            {copy.home.weekTitle(thisWeek.weekIndex)}{" "}
            <span className="muted">{weekRange(thisWeek.weekStart, thisWeek.weekEnd)}</span>
          </h2>
          <Chip tone={LABEL_TONE[thisWeek.label]}>{copy.weekLabel[thisWeek.label]}</Chip>
          {thisWeek.action === "closed" ? <p>{copy.home.closed}</p> : null}
          {thisWeek.action === "waiting" ? <p>{copy.home.waiting(placement.supervisorName)}</p> : null}
          <div className="this-week-action">{thisWeekButton()}</div>
          <InlineError message={action.error} />
        </section>
      ) : null}

      <section className="term" aria-label={copy.home.term}>
        <h2>{copy.home.term}</h2>
        <TermStrip cells={data.strip} onOpen={openWeek} onBuild={(index) => void build(index)} busy={action.busy} />
      </section>

      <dl className="counters">
        <div>
          <dt>{copy.home.counters.signed}</dt>
          <dd>{counters.weeksSigned}</dd>
        </div>
        <div>
          <dt>{copy.home.counters.waiting}</dt>
          <dd>{counters.weeksWaiting}</dd>
        </div>
        <div>
          <dt>{copy.home.counters.hours}</dt>
          <dd>{hours(counters.hoursSeconds)}</dd>
        </div>
        <div>
          <dt>{copy.home.counters.objectives}</dt>
          <dd>{copy.home.objectivesValue(counters.objectivesEvidenced, counters.objectivesTotal)}</dd>
        </div>
      </dl>

      <ul className="link-list">
        {data.hasSigned ? (
          <li>
            <Link to="/me/report">{copy.home.report}</Link>
          </li>
        ) : null}
        <li>
          <Link to={`/objectives?placement=${encodeURIComponent(placement.id)}`}>{copy.nav.objectives}</Link>
        </li>
        <li>
          <Link to="/me/privacy">{copy.home.privacy}</Link>
        </li>
        <li>
          <Link to={`/settings?placement=${encodeURIComponent(placement.id)}`}>{copy.nav.settings}</Link>
        </li>
      </ul>
    </>
  );
}

export function TermStrip({
  cells,
  onOpen,
  onBuild,
  busy = false,
}: {
  cells: WeekCell[];
  onOpen: (weekId: string) => void;
  onBuild?: (weekIndex: number) => void;
  busy?: boolean;
}): ReactNode {
  return (
    <ol className="strip">
      {cells.map((cell) => {
        const content = (
          <>
            <span className="strip-week">{copy.objectives.week(cell.weekIndex)}</span>
            <span className="strip-label">{copy.weekLabel[cell.label]}</span>
          </>
        );
        const className = `strip-cell strip-${LABEL_TONE[cell.label]}`;
        const title = `${copy.objectives.weekFull(cell.weekIndex)}, ${weekRange(cell.weekStart, cell.weekEnd)}: ${copy.weekLabel[cell.label]}`;
        const weekId = cell.weekId;
        return (
          <li key={cell.weekIndex}>
            {weekId ? (
              <button type="button" className={className} title={title} aria-label={title} onClick={() => onOpen(weekId)}>
                {content}
              </button>
            ) : onBuild && cell.label !== "Upcoming" ? (
              <button
                type="button"
                className={className}
                title={title}
                aria-label={title}
                onClick={() => onBuild(cell.weekIndex)}
                disabled={busy}
              >
                {content}
              </button>
            ) : (
              <span className={className} title={title} aria-label={title}>
                {content}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
