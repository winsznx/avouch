# Gate zero report

Run on 22 December 2026, from 15:46 UTC. The owner later asked for the build to continue straight after gate zero, so screens were built in parallel instead of waiting on this report.

Dev site: `one-atlas-h4j6p.atlassian.net` (Forge demo site, Jira and Confluence, seeded data, expires 2027-03-22).
App: `avouch`, app ID `e19227aa-5b2b-4b09-9801-1908ec3bdbb7`, Developer Space `winsznx`.

## Results

| Gate | Result | Evidence | Time |
|---|---|---|---|
| 1. Toolchain and login | Pass | Node 22.24.0 (Node 24.19 on this machine has no npm, so 22 it is). `@forge/cli` 16.2.0. `forge whoami` prints the owner's account, authenticated from `FORGE_EMAIL`/`FORGE_API_TOKEN` in `.env` | 2 min |
| 2. Dev site with Rovo | Site: pass. Rovo: owner step | `forge site provision` created the site, Jira and Confluence are present with seeded projects and spaces. Rovo Chat answering needs a browser session | 4 min |
| 3. Scaffold, deploy, install | Pass for deploy, install and storage. Page render: owner step | `forge lint` reports no issues. Deployed to development and production. Installed in Jira and Confluence on the dev site. A custom entity was written and read back in the deployed app through the web trigger's rate counter | 6 min |
| 4. Jira reads | Pass on real data, through REST as the owner | Created MOBL-58, 59, 60, moved two, commented on one, logged 1.5 h on one. The engine's own code (`weekJql`, `parseIssue`, `changelogEvents`, `commentEvents`, `worklogEvents`) ran against the live responses and returned every event with author, time and link | 8 s gather |
| 5. Confluence reads | Pass on real data, through REST as the owner | Created and edited one page in space MD. CQL `contributor = currentUser()` found it, v2 versions returned both versions with author and time | 1.7 s gather |
| 6. Teamwork Graph | Not run | The TWG endpoint answers "API tokens are not supported for TWG endpoint" (HTTP 401) to a REST call, so it can only be tested through `api.asUser()` inside the app. Code ships with the curated `atlassianUserInTeams` and `atlassianTeamMembers` queries and the two graph scopes | |
| 7. Rovo agent and skill | Deployed. Echo: owner step | `rovo:agent`, six `action` modules and one `rovo:skill` validate and deploy. Every action logs the caller's `accountId` from context | |
| 8. PDF | Built and tested offline. Download in Forge: owner step | pdf-lib renders A4, wraps every cell, passes tests for page size and page breaks. The sign flow attaches the same PDF to the review work item | |
| 9. Scheduled trigger | Pass | `forge logs` shows `sweep: 0 placements, 0 jobs, 367ms` at 16:55:59 UTC, once for each installation (Jira and Confluence). Each job claims its marker before running, so the second run can't send anything twice | |
| 10. Public verification | Pass | The web trigger returns the HTML page signed out, HTTP 200 in 2.7 s, with the "No signed week has this code." verdict. `?format=json` returns JSON | 1 min |
| 11. Real SIWES page | Owner step | Labels stay marked "not checked" in `templates/siwes.ts` until the logbook photos arrive | |
| 12. Second install | Owner step | Production is deployed. Sharing link and second site are the owner's | |

## Rows from gate 4 and 5

These came out of the engine for the owner's week of 21 December, time zone America/New_York:

```
2026-12-22 | Worked on MOBL-58 Gate 4: checkout form validation | 1.5 h | /browse/MOBL-58?focusedWorklogId=10100
2026-12-22 | Created MOBL-58 Gate 4: checkout form validation
2026-12-22 | Created MOBL-59 Gate 4: order history pagination
2026-12-22 | Created MOBL-60 Gate 4: unit tests for cart totals
2026-12-22 | Moved MOBL-58 Gate 4: checkout form validation from To Do to In Progress
2026-12-22 | Moved MOBL-59 Gate 4: order history pagination from To Do to In Progress
2026-12-22 | Commented on MOBL-60 Gate 4: unit tests for cart totals | /browse/MOBL-60?focusedCommentId=84900
2026-12-22 | Created page "Gate 5: API notes ..." in MD
2026-12-22 | Edited page "Gate 5: API notes ..." in MD
```

The worklog sits first because its started time is an hour before the work item was created. That is the backdating case from PRD 5.4, and the line keeps the worklog's created time beside its started time.

## What this run did not prove

- Gates 4 and 5 ran with the owner's API token over REST, not through `api.asUser()` inside Forge. The paths, JQL and parsers are the same code. The as-user permission check, where a work item the trainee can't see stays absent, needs the app opened by a second account.
- No browser session was available to this agent, so nothing has been clicked inside Jira yet: page render, Allow access, Rovo Chat, PDF download in the iframe, the issue panel.

## Choices made

- **Bonus: Best Agents.** Gate 6B, the graph returning the trainee's fresh work items and pages, has not passed on the dev site, so Teamwork Graph can't be claimed. The agent and skill need only Rovo. Both integrations ship.
- **Storage shape.** One entity row per week holds its lines and evidence, instead of one row per line. A signature fingerprints one consistent snapshot, and a week of 40 lines is about 20 KB, far under the value limit. Indexed attributes sit beside a `doc` attribute of type `any`.
- **Chain order.** `prevHash` is the placement's chain head at the moment of signing, so the chain follows signing order. An amendment is a new version of the same week, linked by week number and version, and the verification page reports the older version as superseded.
- **`app.rovo`.** The bundled 16.2.0 schema has no `app.rovo` key, but `forge lint` validates it server-side. Its rules, found by linting: `tag` of at most 8 characters, `description` of at most 100, and `keywords` totalling at most 50 characters. The manifest now declares it and lints clean, so the 5 January 2027 deploy block doesn't apply.
- **Runs on Atlassian.** `forge eligibility` says the app is not eligible because a web trigger can egress data. The public verification page needs that web trigger, so it stays.
- **Global page.** `global:fullPage` deployed and installed without error. `jira:globalPage` stays as the fallback if the page doesn't render.

## What I need from the owner

Everything is in `NEEDS-ME.md`: invite the supervisor and coordinator, open Avouch once and press Allow access, try Rovo Chat, SIWES photos, the Sharing link and the second install.
