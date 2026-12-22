import { useEffect, type ReactNode } from "react";
import { useCall } from "./api";
import { EmptyState } from "./components/empty-state";
import { LoadState } from "./components/load-state";
import { Nav } from "./components/nav";
import { copy } from "./content/copy";
import { Link, RouterProvider, useRouter, type Route } from "./router";
import { CohortRoute } from "./routes/cohort";
import { EvidenceRoute } from "./routes/evidence";
import { HomeRoute } from "./routes/home";
import { InboxRoute } from "./routes/inbox";
import { ObjectivesRoute } from "./routes/objectives";
import { PracticeRoute } from "./routes/practice";
import { PrivacyRoute } from "./routes/privacy";
import { ReportRoute } from "./routes/report";
import { SettingsRoute } from "./routes/settings";
import { SignRoute } from "./routes/sign";
import { StartRoute } from "./routes/start";
import { TemplatesRoute } from "./routes/templates";
import { TermRoute } from "./routes/term";
import { VerifyRoute } from "./routes/verify";
import { WeekRoute } from "./routes/week";
import { defaultPath, ViewerProvider } from "./viewer";

export function App(): ReactNode {
  return (
    <RouterProvider>
      <Shell />
    </RouterProvider>
  );
}

function Shell(): ReactNode {
  const viewer = useCall("getViewer", {}, { keepPrevious: true });
  const { route, query } = useRouter();
  return (
    <div className="app">
      <LoadState loaded={viewer} rows={6}>
        {(data) => (
          <ViewerProvider value={{ viewer: data, reloadViewer: viewer.reload }}>
            <Nav route={route} />
            <main className="main">
              <Screen route={route} query={query} home={defaultPath(data)} />
            </main>
          </ViewerProvider>
        )}
      </LoadState>
    </div>
  );
}

function Screen({ route, query, home }: { route: Route; query: URLSearchParams; home: string }): ReactNode {
  switch (route.name) {
    case "root":
      return <Redirect to={home} />;
    case "start":
      return <StartRoute />;
    case "practice":
      return <PracticeRoute />;
    case "home":
      return <HomeRoute />;
    case "week":
      return <WeekRoute key={route.weekId} weekId={route.weekId} />;
    case "evidence":
      return <EvidenceRoute key={route.weekId} weekId={route.weekId} />;
    case "privacy":
      return <PrivacyRoute />;
    case "myReport":
      return <ReportRoute placementId={null} />;
    case "objectives":
      return <ObjectivesRoute />;
    case "inbox":
      return <InboxRoute />;
    case "sign":
      return <SignRoute key={route.weekId} weekId={route.weekId} />;
    case "reviewReport":
      return <ReportRoute key={route.placementId} placementId={route.placementId} />;
    case "cohort":
      return <CohortRoute />;
    case "term":
      return <TermRoute key={route.placementId} placementId={route.placementId} />;
    case "verify":
      return <VerifyRoute key={query.get("code") ?? ""} />;
    case "templates":
      return <TemplatesRoute />;
    case "settings":
      return <SettingsRoute />;
    case "notFound":
      return (
        <EmptyState message={copy.common.notFound}>
          <Link to="/" className="button">
            {copy.common.goHome}
          </Link>
        </EmptyState>
      );
  }
}

function Redirect({ to }: { to: string }): ReactNode {
  const { replace } = useRouter();
  useEffect(() => {
    replace(to);
  }, [replace, to]);
  return null;
}
