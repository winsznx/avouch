import { useState, type ReactNode } from "react";
import type { VerifyResult } from "../../shared/api";
import { useCall } from "../api";
import { Chip } from "../components/chip";
import { InlineError } from "../components/error-state";
import { LoadState } from "../components/load-state";
import { copy } from "../content/copy";
import { dateTime, weekRange } from "../format";
import { useRouter } from "../router";

const CODE = /^AV-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function normaliseCode(input: string): string | null {
  const compact = input.trim().toUpperCase().replace(/\s+/g, "");
  return CODE.test(compact) ? compact : null;
}

export function VerifyRoute(): ReactNode {
  const { query } = useRouter();
  const initial = query.get("code") ?? "";
  const [text, setText] = useState(initial);
  const [code, setCode] = useState<string | null>(normaliseCode(initial));
  const [formatError, setFormatError] = useState<string | null>(
    initial !== "" && normaliseCode(initial) === null ? copy.verify.badFormat : null,
  );
  const result = useCall("verifyCode", { code: code ?? "" }, { skip: code === null });

  return (
    <div className="page page-narrow">
      <header className="page-header">
        <h1>{copy.verify.title}</h1>
        <p className="page-sub">{copy.verify.lede}</p>
      </header>
      <form
        className="verify-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = normaliseCode(text);
          setFormatError(next === null ? copy.verify.badFormat : null);
          if (next !== null) {
            if (next === code) result.reload();
            else setCode(next);
          }
        }}
      >
        <label className="field">
          <span>{copy.verify.field}</span>
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={copy.verify.placeholder}
            autoCapitalize="characters"
            spellCheck={false}
            className="input-code"
          />
        </label>
        <button type="submit" className="button button-primary">
          {copy.verify.check}
        </button>
      </form>
      <InlineError message={formatError} />
      {result.idle ? null : (
        <LoadState loaded={result} rows={4} label={copy.verify.checking}>
          {(data) => <Verdict result={data} />}
        </LoadState>
      )}
    </div>
  );
}

function Verdict({ result }: { result: VerifyResult }): ReactNode {
  const good = result.verdict === "match";
  const bad = result.verdict === "mismatch";
  const rows: { label: string; value: string }[] = [];
  if (result.traineeName) rows.push({ label: copy.verify.fields.trainee, value: result.traineeName });
  if (result.weekIndex !== null && result.weekStart && result.weekEnd) {
    rows.push({
      label: copy.verify.fields.week,
      value: copy.verify.weekValue(result.weekIndex, weekRange(result.weekStart, result.weekEnd)),
    });
  }
  if (result.signerName) {
    rows.push({
      label: copy.verify.fields.signer,
      value: result.signerRole ? copy.verify.signerValue(result.signerName, result.signerRole) : result.signerName,
    });
  }
  if (result.signedAt) rows.push({ label: copy.verify.fields.signedAt, value: copy.verify.utc(dateTime(result.signedAt, "UTC")) });
  if (result.version !== null) rows.push({ label: copy.verify.fields.version, value: String(result.version) });
  if (result.fingerprint) rows.push({ label: copy.verify.fields.fingerprint, value: result.fingerprint });
  if (result.chainPosition !== null && result.chainLength !== null && result.chainIntact !== null) {
    rows.push({
      label: copy.verify.fields.chain,
      value: copy.verify.chainValue(result.chainPosition, result.chainLength, result.chainIntact),
    });
  }
  return (
    <section
      className={`verdict ${good ? "verdict-good" : bad ? "verdict-bad" : "verdict-neutral"}`}
      aria-live="polite"
    >
      {result.practice ? <Chip tone="info">{copy.common.practiceSignature}</Chip> : null}
      <p className="verdict-text">{copy.verify.verdict[result.verdict]}</p>
      {rows.length > 0 ? (
        <dl className="verdict-fields">
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd className={row.label === copy.verify.fields.fingerprint ? "mono-break" : undefined}>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}
