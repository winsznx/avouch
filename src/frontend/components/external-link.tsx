import { router } from "@forge/bridge";
import type { ReactNode } from "react";

export function openExternal(url: string): void {
  router.open(url).catch(() => {
    window.open(url, "_blank", "noopener");
  });
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }): ReactNode {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        event.preventDefault();
        openExternal(href);
      }}
    >
      {children}
    </a>
  );
}
