import type { Template, TemplateField } from "../src/core/template";

const OBJECTIVE_COLUMN_LABEL = "Laufende Nummer: Bezug zum Ausbildungsrahmenplan";

function columns(sectionLabel: string): TemplateField[] {
  return [
    { label: sectionLabel, bind: "line.text" },
    { label: "Stunden", bind: "line.hours" },
    { label: OBJECTIVE_COLUMN_LABEL, bind: "line.objective" },
  ];
}

const WORK = "Betriebliche Tätigkeiten";
const INSTRUCTION =
  "Unterweisungen bzw. überbetriebliche Unterweisungen (z. B. im Handwerk), betrieblicher Unterricht, sonstige Schulungen";
const SCHOOL = "Themen des Berufsschulunterrichts";

export const IHK_TEMPLATE: Template = {
  id: "ihk",
  version: 1,
  title: "Ausbildungsnachweis (wöchentlich)",
  builtIn: true,
  objectiveLabel: "Ausbildungsrahmenplan, laufende Nummer",
  voice: "keywords",
  header: [
    { label: "Name der/des Auszubildenden", bind: "trainee.name" },
    { label: "Ausbildungsjahr", bind: "trainee.year" },
    { label: "Gegebenenfalls ausbildende Abteilung", bind: "placement.department" },
    { label: "Ausbildungswoche vom", bind: "week.start" },
    { label: "bis", bind: "week.end" },
  ],
  sections: [
    { label: WORK, rowMode: "perWeek", feeds: ["work", "offJob"], columns: columns(WORK) },
    { label: INSTRUCTION, rowMode: "perWeek", feeds: ["instruction"], columns: columns(INSTRUCTION) },
    { label: SCHOOL, rowMode: "perWeek", feeds: ["school"], columns: columns(SCHOOL) },
  ],
  attestation:
    "Durch die nachfolgende Unterschrift wird die Richtigkeit und Vollständigkeit der obigen Angaben bestätigt.",
  blocks: [
    { kind: "signature", label: "Datum, Unterschrift Auszubildende/r", role: "trainee" },
    { kind: "signature", label: "Datum, Unterschrift Ausbildender oder Ausbilderin/Ausbilder", role: "supervisor" },
  ],
  footer:
    "Nach Anlage 3b der Regelungen zum Führen von Ausbildungsnachweisen, IHK Mittleres Ruhrgebiet, Stand 17. Mai 2022.",
  notChecked: [],
};
