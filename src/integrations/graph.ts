import api from "@forge/api";

import { asArray, asRecord, asString } from "../core/parse";

const USER_TEAMS = `query avouch_userTeams($userId: ID!) {
  atlassianUserInTeams(userId: $userId, first: 5) {
    edges { node { ... on AtlassianTeam { id displayName } } }
  }
}`;

const TEAM_MEMBERS = `query avouch_teamMembers($teamAri: ID!) {
  atlassianTeamMembers(teamAri: $teamAri, first: 25) {
    edges { node { ... on AtlassianUser { id } } }
  }
}`;

export function userAri(accountId: string): string {
  return `ari:cloud:identity::user/${accountId}`;
}

export function accountIdFromAri(ari: string): string | null {
  const match = /user\/([^/]+)$/.exec(ari);
  return match?.[1] ?? null;
}

async function graph(query: string, variables: Record<string, string>): Promise<Record<string, unknown> | null> {
  const response = await api.asUser().requestTeamworkGraph(query, variables);
  if (!response.ok) {
    console.warn(`Teamwork Graph ${response.status}`);
    return null;
  }
  const body = asRecord(await response.json());
  if (asArray(body.errors).length > 0) {
    console.warn("Teamwork Graph errors", JSON.stringify(body.errors).slice(0, 500));
    return null;
  }
  return asRecord(body.data);
}

function nodes(data: Record<string, unknown> | null, field: string): Record<string, unknown>[] {
  if (!data) return [];
  return asArray(asRecord(data[field]).edges).map((edge) => asRecord(asRecord(edge).node));
}

export interface TeamMates {
  teamName: string;
  memberAccountIds: string[];
}

export async function teamMates(accountId: string): Promise<TeamMates | null> {
  const teams = nodes(await graph(USER_TEAMS, { userId: userAri(accountId) }), "atlassianUserInTeams");
  const team = teams[0];
  const teamAri = team ? asString(team.id) : null;
  if (!team || !teamAri) return null;
  const members = nodes(await graph(TEAM_MEMBERS, { teamAri }), "atlassianTeamMembers")
    .map((member) => accountIdFromAri(asString(member.id) ?? ""))
    .filter((id): id is string => id !== null && id !== accountId);
  return { teamName: asString(team.displayName) ?? "", memberAccountIds: members };
}
