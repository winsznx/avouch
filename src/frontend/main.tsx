import { view } from "@forge/bridge";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app";
import { IssuePanel } from "./issue-panel";
import { asIssueKey } from "./panel-context";
import "./styles.css";

async function chooseRoot(): Promise<ReactNode> {
  try {
    const context = await view.getContext();
    const issueKey = asIssueKey(context.moduleKey, context.extension);
    if (issueKey) return <IssuePanel issueKey={issueKey} />;
  } catch (error) {
    console.warn("Forge context unavailable", error);
  }
  return <App />;
}

const container = document.getElementById("root");
if (container) {
  const root = createRoot(container);
  void chooseRoot().then((node) => root.render(<StrictMode>{node}</StrictMode>));
}
