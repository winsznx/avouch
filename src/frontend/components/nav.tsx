import type { ReactNode } from "react";
import { copy } from "../content/copy";
import { Link, type Route } from "../router";
import { rolesOf, useViewer } from "../viewer";

interface NavItem {
  to: string;
  label: string;
  active: Route["name"][];
  show: boolean;
}

export function Nav({ route }: { route: Route }): ReactNode {
  const { viewer } = useViewer();
  const roles = rolesOf(viewer);
  const items: NavItem[] = [
    { to: "/start", label: copy.nav.start, active: ["start"], show: !roles.hasRole },
    { to: "/me", label: copy.nav.me, active: ["home", "week", "evidence", "privacy", "myReport"], show: roles.trainee },
    { to: "/review", label: copy.nav.review, active: ["inbox", "sign", "reviewReport"], show: roles.supervisor },
    { to: "/cohort", label: copy.nav.cohort, active: ["cohort", "term"], show: roles.coordinator || roles.supervisor },
    { to: "/objectives", label: copy.nav.objectives, active: ["objectives"], show: roles.hasRole },
    { to: "/templates", label: copy.nav.templates, active: ["templates"], show: roles.supervisor || roles.coordinator },
    { to: "/settings", label: copy.nav.settings, active: ["settings"], show: roles.hasRole },
    { to: "/verify", label: copy.nav.verify, active: ["verify"], show: true },
    { to: "/practice", label: copy.nav.practice, active: ["practice"], show: true },
  ];
  return (
    <nav className="nav" aria-label={copy.nav.label}>
      <Link to="/" className="nav-brand">
        {copy.product.name}
      </Link>
      <ul className="nav-items">
        {items
          .filter((item) => item.show)
          .map((item) => {
            const current = item.active.includes(route.name);
            return (
              <li key={item.to}>
                <Link to={item.to} className="nav-link" current={current}>
                  {item.label}
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}
