import type { ReactNode } from "react";
import type { PrintCell, PrintModel } from "../../core/print-model";
import { copy } from "../content/copy";

const LONG_TOKEN = /\S{25,}/;

function cellClass(cell: PrintCell): string | undefined {
  const classes = [cell.manual ? "paper-cell-manual" : "", LONG_TOKEN.test(cell.text) ? "paper-cell-long" : ""].filter(Boolean);
  return classes.length > 0 ? classes.join(" ") : undefined;
}

export function PrintPreview({ model }: { model: PrintModel }): ReactNode {
  return (
    <article className="paper" aria-label={model.title}>
      {model.practice ? <p className="paper-practice">{copy.common.practiceBanner}</p> : null}
      <h2 className="paper-title">{model.title}</h2>
      {model.header.length > 0 ? (
        <dl className="paper-header">
          {model.header.map((field, i) => (
            <div key={`${field.label}-${i}`} className="paper-header-field">
              <dt>{field.label}</dt>
              <dd>{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {model.sections.map((section, sectionIndex) => (
        <section key={`${section.label}-${sectionIndex}`} className="paper-section">
          <h3>{section.label}</h3>
          <table className="paper-table">
            <thead>
              <tr>
                {section.columns.map((column, i) => (
                  <th key={`${column}-${i}`} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className={row.blank ? "paper-row-blank" : undefined}>
                  {row.cells.map((cell, cellIndex) => (
                    <td key={cellIndex} className={cellClass(cell)}>
                      {cell.text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {section.totalHours ? (
              <tfoot>
                <tr>
                  <td colSpan={Math.max(section.columns.length, 1)}>{section.totalHours}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </section>
      ))}
      {model.attestation ? <p className="paper-attestation">{model.attestation}</p> : null}
      {model.blocks.map((block, i) => (
        <section key={`${block.label}-${i}`} className={`paper-block paper-block-${block.kind}`}>
          <h3>{block.label}</h3>
          {block.lines.length > 0 ? (
            block.lines.map((line, lineIndex) => <p key={lineIndex}>{line}</p>)
          ) : (
            <p className="paper-block-empty" aria-hidden="true" />
          )}
        </section>
      ))}
      {model.seal ? (
        <footer className="paper-seal">
          <p>{model.seal.signedLine}</p>
          <p className="paper-seal-code">{model.seal.code}</p>
          <p className="paper-seal-hash">{model.seal.fingerprint}</p>
          {model.seal.verifyUrl ? <p>{model.seal.verifyUrl}</p> : null}
        </footer>
      ) : null}
      {model.footer ? <p className="paper-footer">{model.footer}</p> : null}
    </article>
  );
}
