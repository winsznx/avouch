import { useState, type ReactNode } from "react";
import type { Exclusions } from "../../core/types";
import type { PickerOption } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { ErrorState, InlineError } from "../components/error-state";
import { Notice } from "../components/notice";
import { Skeleton } from "../components/skeleton";
import { copy } from "../content/copy";
import { useViewer } from "../viewer";

export function PrivacyRoute(): ReactNode {
  const { viewer } = useViewer();
  const exclusions = useCall("getExclusions", {});
  const projects = useCall("listProjects", {});
  const spaces = useCall("listSpaces", {}, { skip: !viewer.confluenceAvailable });
  const loads = [exclusions, projects, ...(spaces.idle ? [] : [spaces])];
  const failed = loads.find((loaded) => loaded.state === "error");

  let body: ReactNode;
  if (failed) {
    body = (
      <ErrorState
        message={failed.error ?? undefined}
        onRetry={() => loads.forEach((loaded) => loaded.state === "error" && loaded.reload())}
      />
    );
  } else if (exclusions.state !== "ready" || projects.state !== "ready" || (!spaces.idle && spaces.state !== "ready")) {
    body = <Skeleton rows={6} />;
  } else {
    body = (
      <ExclusionsForm
        initial={exclusions.data}
        projects={projects.data}
        spaces={spaces.state === "ready" ? spaces.data : []}
        showSpaces={viewer.confluenceAvailable}
      />
    );
  }

  return (
    <div className="page page-narrow">
      <header className="page-header">
        <h1>{copy.privacy.title}</h1>
        <p className="page-sub">{copy.privacy.lede}</p>
      </header>
      {body}
    </div>
  );
}

function toggleIn(list: string[], key: string): string[] {
  return list.includes(key) ? list.filter((value) => value !== key) : [...list, key];
}

function ExclusionsForm({
  initial,
  projects,
  spaces,
  showSpaces,
}: {
  initial: Exclusions;
  projects: PickerOption[];
  spaces: PickerOption[];
  showSpaces: boolean;
}): ReactNode {
  const action = useAction();
  const [projectKeys, setProjectKeys] = useState(initial.projects);
  const [spaceKeys, setSpaceKeys] = useState(initial.spaces);
  const [items, setItems] = useState(initial.items);
  const [itemText, setItemText] = useState("");
  const [saved, setSaved] = useState(false);

  const projectOptions = withMissing(projects, projectKeys);
  const spaceOptions = withMissing(spaces, spaceKeys);

  const save = async (): Promise<void> => {
    setSaved(false);
    const result = await action.run(() => call("saveExclusions", { projects: projectKeys, spaces: spaceKeys, items }));
    if (result.ok) {
      setProjectKeys(result.value.projects);
      setSpaceKeys(result.value.spaces);
      setItems(result.value.items);
      setSaved(true);
    }
  };

  const addItem = (): void => {
    const key = itemText.trim().toUpperCase();
    if (key !== "" && !items.includes(key)) setItems([...items, key]);
    setItemText("");
  };

  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset className="checks card">
        <legend>{copy.privacy.projects}</legend>
        {projectOptions.length === 0 ? <p className="muted">{copy.privacy.noProjects}</p> : null}
        {projectOptions.map((option) => (
          <label key={option.key} className="check">
            <input
              type="checkbox"
              checked={projectKeys.includes(option.key)}
              onChange={() => setProjectKeys(toggleIn(projectKeys, option.key))}
            />
            <span>
              {option.name} ({option.key})
            </span>
          </label>
        ))}
      </fieldset>

      {showSpaces ? (
        <fieldset className="checks card">
          <legend>{copy.privacy.spaces}</legend>
          {spaceOptions.length === 0 ? <p className="muted">{copy.privacy.noSpaces}</p> : null}
          {spaceOptions.map((option) => (
            <label key={option.key} className="check">
              <input
                type="checkbox"
                checked={spaceKeys.includes(option.key)}
                onChange={() => setSpaceKeys(toggleIn(spaceKeys, option.key))}
              />
              <span>
                {option.name} ({option.key})
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}

      <fieldset className="card">
        <legend>{copy.privacy.items}</legend>
        {items.length === 0 ? <p className="muted">{copy.privacy.noItems}</p> : null}
        <ul className="token-list">
          {items.map((item) => (
            <li key={item}>
              <span>{item}</span>
              <button
                type="button"
                className="button button-subtle"
                onClick={() => setItems(items.filter((value) => value !== item))}
                aria-label={`${copy.common.remove} ${item}`}
              >
                {copy.common.remove}
              </button>
            </li>
          ))}
        </ul>
        <div className="field-row">
          <label className="field">
            <span>{copy.privacy.addItem}</span>
            <input
              value={itemText}
              placeholder={copy.privacy.itemPlaceholder}
              onChange={(event) => setItemText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addItem();
                }
              }}
            />
            <small>{copy.privacy.itemsHelp}</small>
          </label>
          <button type="button" className="button" onClick={addItem}>
            {copy.common.add}
          </button>
        </div>
      </fieldset>

      {saved ? <Notice tone="success">{copy.privacy.saved}</Notice> : null}
      <InlineError message={action.error} />
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={action.busy}>
          {action.busy ? copy.common.saving : copy.privacy.save}
        </button>
      </div>
    </form>
  );
}

function withMissing(options: PickerOption[], keys: string[]): PickerOption[] {
  const known = new Set(options.map((option) => option.key));
  return [...options, ...keys.filter((key) => !known.has(key)).map((key) => ({ key, name: key }))];
}
