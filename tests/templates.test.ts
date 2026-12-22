import { describe, expect, it } from "vitest";
import { validateTemplate } from "../src/core/template";
import type { Template } from "../src/core/template";
import { BUILT_IN_TEMPLATES, findBuiltIn } from "../templates";
import { OFFJOB_TEMPLATE } from "../templates/offjob";
import { SIWES_TEMPLATE } from "../templates/siwes";

function labels(template: Template): string[] {
  return [
    template.title,
    ...template.header.map((field) => field.label),
    ...template.sections.flatMap((section) => [section.label, ...section.columns.map((column) => column.label)]),
    ...template.blocks.map((block) => block.label),
  ];
}

describe("built-in templates", () => {
  it("are valid, built in and version 1", () => {
    expect(BUILT_IN_TEMPLATES.map((template) => template.id)).toEqual(["siwes", "ihk", "offjob"]);
    for (const template of BUILT_IN_TEMPLATES) {
      expect(validateTemplate(template)).toBeNull();
      expect(template.builtIn).toBe(true);
      expect(template.version).toBe(1);
    }
  });

  it("are found by id", () => {
    expect(findBuiltIn("ihk")?.id).toBe("ihk");
    expect(findBuiltIn("missing")).toBeUndefined();
  });

  it("list every unchecked SIWES and off-the-job label", () => {
    for (const template of [SIWES_TEMPLATE, OFFJOB_TEMPLATE]) {
      for (const label of labels(template)) expect(template.notChecked).toContain(label);
    }
  });

  it("mark nothing unchecked on the IHK form", () => {
    expect(findBuiltIn("ihk")?.notChecked).toEqual([]);
  });
});
