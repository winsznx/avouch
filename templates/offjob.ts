import type { Template } from "../src/core/template";

export const OFFJOB_TEMPLATE: Template = {
  id: "offjob",
  version: 1,
  title: "Off-the-job training hours log",
  builtIn: true,
  objectiveLabel: "Objectives",
  voice: "sentences",
  header: [
    { label: "Apprentice", bind: "trainee.name" },
    { label: "Week", bind: "week.range" },
  ],
  sections: [
    {
      label: "Off-the-job training",
      rowMode: "perWeek",
      feeds: ["offJob", "instruction", "work", "school"],
      columns: [
        { label: "Date", bind: "day.date" },
        { label: "Activity", bind: "line.text" },
        { label: "Type of training", bind: "line.feed" },
        { label: "Hours", bind: "line.hours" },
        { label: "Evidence link", bind: "line.evidence" },
        { label: "Objective", bind: "line.objective" },
      ],
    },
  ],
  attestation: null,
  blocks: [{ kind: "signature", label: "Confirmed by", role: "supervisor" }],
  footer: "Week total is the sum of the Hours column.",
  notChecked: [
    "Off-the-job training hours log",
    "Apprentice",
    "Week",
    "Off-the-job training",
    "Date",
    "Activity",
    "Type of training",
    "Hours",
    "Evidence link",
    "Objective",
    "Confirmed by",
    "Week total is the sum of the Hours column.",
  ],
};
