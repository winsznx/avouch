import { createContext, useContext, type ReactNode } from "react";
import type { PlacementSummary, ViewerContext } from "../shared/api";

interface ViewerState {
  viewer: ViewerContext;
  reloadViewer: () => void;
}

const Context = createContext<ViewerState | null>(null);

export function ViewerProvider({ value, children }: { value: ViewerState; children: ReactNode }): ReactNode {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useViewer(): ViewerState {
  const state = useContext(Context);
  if (!state) throw new Error("useViewer needs ViewerProvider");
  return state;
}

export function allPlacements(viewer: ViewerContext): PlacementSummary[] {
  const seen = new Map<string, PlacementSummary>();
  for (const placement of [...viewer.traineeOf, ...viewer.supervisorOf, ...viewer.coordinatorOf]) {
    if (!seen.has(placement.id)) seen.set(placement.id, placement);
  }
  return [...seen.values()];
}

export function pickPlacement(viewer: ViewerContext, requested: string | null): PlacementSummary | null {
  const placements = allPlacements(viewer);
  return placements.find((placement) => placement.id === requested) ?? placements[0] ?? null;
}

export interface ViewerRoles {
  trainee: boolean;
  supervisor: boolean;
  coordinator: boolean;
  hasRole: boolean;
}

export function rolesOf(viewer: ViewerContext): ViewerRoles {
  const trainee = viewer.traineeOf.length > 0;
  const supervisor = viewer.supervisorOf.length > 0;
  const coordinator = viewer.isCoordinator || viewer.coordinatorOf.length > 0;
  return { trainee, supervisor, coordinator, hasRole: trainee || supervisor || coordinator };
}

export function defaultPath(viewer: ViewerContext): string {
  const roles = rolesOf(viewer);
  if (roles.trainee) return "/me";
  if (roles.supervisor) return "/review";
  if (roles.coordinator) return "/cohort";
  return "/start";
}
