import { useId, useRef, useState, type ReactNode } from "react";
import type { PersonOption } from "../../shared/api";
import { useCall } from "../api";
import { copy } from "../content/copy";

const DEBOUNCE_MS = 250;

export function PersonPicker({
  label,
  value,
  onChange,
  hint,
  optional = false,
}: {
  label: string;
  value: PersonOption | null;
  onChange: (person: PersonOption | null) => void;
  hint?: string;
  optional?: boolean;
}): ReactNode {
  const inputId = useId();
  const listId = useId();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const timer = useRef<number | null>(null);
  const results = useCall("searchUsers", { query }, { skip: value !== null || query.trim().length < 2 });

  const type = (next: string): void => {
    setText(next);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setQuery(next.trim()), DEBOUNCE_MS);
  };

  const pick = (person: PersonOption): void => {
    onChange(person);
    setText("");
    setQuery("");
  };

  return (
    <div className="field">
      <label htmlFor={inputId}>
        {label}
        {optional ? <small> ({copy.common.optional})</small> : null}
      </label>
      {value ? (
        <div className="person-picked">
          <span>{value.displayName}</span>
          {hint ? <small className="muted">{hint}</small> : null}
          <button type="button" className="button button-subtle" onClick={() => onChange(null)}>
            {copy.people.clear}
          </button>
        </div>
      ) : (
        <>
          <input
            id={inputId}
            value={text}
            autoComplete="off"
            placeholder={copy.people.searchPlaceholder}
            onChange={(event) => type(event.target.value)}
            aria-controls={listId}
          />
          <div id={listId} aria-live="polite">
            {results.idle ? null : results.state === "loading" ? (
              <p className="muted">{copy.people.searching}</p>
            ) : results.state === "error" ? (
              <p className="inline-error">{results.error}</p>
            ) : results.data.length === 0 ? (
              <p className="muted">{copy.people.noMatches}</p>
            ) : (
              <ul className="person-results">
                {results.data.map((person) => (
                  <li key={person.accountId}>
                    <button type="button" className="person-option" onClick={() => pick(person)}>
                      {person.displayName}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
