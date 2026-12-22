import { NeedsAuthenticationError } from "@forge/api";
import { describe, expect, it } from "vitest";

import { UserError, mustPropagate } from "../src/resolvers/context";

describe("resolver error handling", () => {
  it("lets Forge's consent error through so the Allow access prompt can show", () => {
    expect(mustPropagate(new NeedsAuthenticationError("needs consent", "jira"))).toBe(true);
  });

  it("does not pass through ordinary failures", () => {
    expect(mustPropagate(new Error("Jira 500"))).toBe(false);
    expect(mustPropagate(new UserError("Pick a supervisor."))).toBe(false);
  });
});
