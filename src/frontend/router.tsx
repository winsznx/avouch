import { view } from "@forge/bridge";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Route =
  | { name: "root" }
  | { name: "start" }
  | { name: "practice" }
  | { name: "home" }
  | { name: "week"; weekId: string }
  | { name: "evidence"; weekId: string }
  | { name: "privacy" }
  | { name: "myReport" }
  | { name: "objectives" }
  | { name: "inbox" }
  | { name: "sign"; weekId: string }
  | { name: "reviewReport"; placementId: string }
  | { name: "cohort" }
  | { name: "term"; placementId: string }
  | { name: "verify" }
  | { name: "templates" }
  | { name: "settings" }
  | { name: "notFound" };

type Matcher = (segments: string[]) => Route | null;

const exact =
  (path: string[], route: Route): Matcher =>
  (segments) =>
    segments.length === path.length && path.every((part, i) => part === segments[i]) ? route : null;

const withParam =
  (prefix: string[], suffix: string[], build: (param: string) => Route): Matcher =>
  (segments) => {
    if (segments.length !== prefix.length + 1 + suffix.length) return null;
    if (!prefix.every((part, i) => part === segments[i])) return null;
    if (!suffix.every((part, i) => part === segments[prefix.length + 1 + i])) return null;
    const param = segments[prefix.length];
    return param ? build(decodeURIComponent(param)) : null;
  };

const MATCHERS: Matcher[] = [
  exact([], { name: "root" }),
  exact(["start"], { name: "start" }),
  exact(["practice"], { name: "practice" }),
  exact(["me"], { name: "home" }),
  exact(["me", "privacy"], { name: "privacy" }),
  exact(["me", "report"], { name: "myReport" }),
  withParam(["me", "week"], ["evidence"], (weekId) => ({ name: "evidence", weekId })),
  withParam(["me", "week"], [], (weekId) => ({ name: "week", weekId })),
  exact(["objectives"], { name: "objectives" }),
  exact(["review"], { name: "inbox" }),
  withParam(["review", "report"], [], (placementId) => ({ name: "reviewReport", placementId })),
  withParam(["review"], [], (weekId) => ({ name: "sign", weekId })),
  exact(["cohort"], { name: "cohort" }),
  withParam(["cohort"], [], (placementId) => ({ name: "term", placementId })),
  exact(["verify"], { name: "verify" }),
  exact(["templates"], { name: "templates" }),
  exact(["settings"], { name: "settings" }),
];

export function matchRoute(pathname: string): Route {
  const segments = pathname.split("/").filter((part) => part !== "");
  for (const matcher of MATCHERS) {
    const route = matcher(segments);
    if (route) return route;
  }
  return { name: "notFound" };
}

interface Place {
  pathname: string;
  search: string;
}

interface Navigator {
  place: Place;
  push: (path: string) => void;
  replace: (path: string) => void;
}

interface HistoryLike {
  location: { pathname: string; search: string };
  push: (path: string) => void;
  replace: (path: string) => void;
  listen: (listener: () => void) => () => void;
}

function memoryHistory(): HistoryLike {
  const listeners = new Set<() => void>();
  const location = { pathname: "/", search: "" };
  const go = (path: string): void => {
    const url = new URL(path, "https://avouch.local");
    location.pathname = url.pathname;
    location.search = url.search;
    listeners.forEach((listener) => listener());
  };
  return {
    location,
    push: go,
    replace: go,
    listen: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const RouterContext = createContext<Navigator | null>(null);

export function RouterProvider({ children }: { children: ReactNode }): ReactNode {
  const [history, setHistory] = useState<HistoryLike | null>(null);
  const [place, setPlace] = useState<Place | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    const attach = (next: HistoryLike): void => {
      if (cancelled) return;
      const read = (): void => setPlace({ pathname: next.location.pathname, search: next.location.search });
      unlisten = next.listen(read);
      setHistory(next);
      read();
    };
    view.createHistory().then(
      (forgeHistory) =>
        attach({
          get location() {
            return forgeHistory.location;
          },
          push: (path) => forgeHistory.push(path),
          replace: (path) => forgeHistory.replace(path),
          listen: (listener) => forgeHistory.listen(() => listener()),
        }),
      () => attach(memoryHistory()),
    );
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  if (!history || !place) return null;
  const navigator: Navigator = {
    place,
    push: (path) => history.push(path),
    replace: (path) => history.replace(path),
  };
  return <RouterContext.Provider value={navigator}>{children}</RouterContext.Provider>;
}

export function useRouter(): {
  route: Route;
  query: URLSearchParams;
  navigate: (path: string) => void;
  replace: (path: string) => void;
} {
  const navigator = useContext(RouterContext);
  if (!navigator) throw new Error("useRouter needs RouterProvider");
  return {
    route: matchRoute(navigator.place.pathname),
    query: new URLSearchParams(navigator.place.search),
    navigate: navigator.push,
    replace: navigator.replace,
  };
}

export function Link({
  to,
  children,
  className,
  current = false,
}: {
  to: string;
  children: ReactNode;
  className?: string;
  current?: boolean;
}): ReactNode {
  const { navigate } = useRouter();
  return (
    <a
      href={to}
      className={className}
      aria-current={current ? "page" : undefined}
      onClick={(event) => {
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
