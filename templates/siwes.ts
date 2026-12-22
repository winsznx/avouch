import type { Template } from "../src/core/template";

export const SIWES_TEMPLATE: Template = {
  id: "siwes",
  version: 1,
  title: "SIWES weekly logbook",
  builtIn: true,
  objectiveLabel: "Departmental objectives",
  voice: "sentences",
  header: [
    { label: "Name of student", bind: "trainee.name" },
    { label: "Week ending", bind: "week.end" },
    { label: "Department/Section", bind: "placement.department" },
  ],
  sections: [
    {
      label: "Description of work done",
      rowMode: "perDay",
      feeds: ["work", "instruction", "offJob", "school"],
      columns: [
        { label: "Day", bind: "day.name" },
        { label: "Date", bind: "day.date" },
        { label: "Description of work done", bind: "line.text" },
      ],
    },
    {
      label: "Weekly summary",
      rowMode: "perWeek",
      feeds: [],
      columns: [{ label: "Weekly summary", bind: "week.summary" }],
    },
    {
      label: "Sketches/diagrams",
      rowMode: "perWeek",
      feeds: [],
      columns: [{ label: "Sketches/diagrams", bind: "week.sketches" }],
    },
  ],
  attestation: null,
  blocks: [
    { kind: "comment", label: "Comment by industry-based supervisor", role: "supervisor" },
    { kind: "signature", label: "Name, Signature, Date", role: "supervisor" },
    { kind: "comment", label: "Comment by institution-based supervisor", role: "coordinator" },
  ],
  footer: "",
  notChecked: [
    "SIWES weekly logbook",
    "Name of student",
    "Week ending",
    "Department/Section",
    "Description of work done",
    "Day",
    "Date",
    "Weekly summary",
    "Sketches/diagrams",
    "Comment by industry-based supervisor",
    "Name, Signature, Date",
    "Comment by institution-based supervisor",
  ],
};
