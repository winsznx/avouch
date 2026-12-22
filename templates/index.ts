import type { Template } from "../src/core/template";
import { IHK_TEMPLATE } from "./ihk";
import { OFFJOB_TEMPLATE } from "./offjob";
import { SIWES_TEMPLATE } from "./siwes";

export const BUILT_IN_TEMPLATES: Template[] = [SIWES_TEMPLATE, IHK_TEMPLATE, OFFJOB_TEMPLATE];

export function findBuiltIn(id: string): Template | undefined {
  return BUILT_IN_TEMPLATES.find((template) => template.id === id);
}
