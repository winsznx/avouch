# Avouch

**A trainee's weekly logbook, written from the work they actually did, and signed by someone who can check it.**

![A real run on a Jira site: the supervisor signs week 12, the verification code matches, then the integrity drill changes one character in week 5 and the same check fails with "This record does not match its signature"](docs/media/avouch-sign-verify.gif)

Apprentices and industrial trainees keep a weekly logbook that a supervisor signs. Most of them write it from memory, and the supervisor signs a page they can't check. Avouch is an Atlassian Forge app that builds each week from what Jira and Confluence already recorded: one line per issue move, comment, worklog or page edit, each linked to its evidence. The supervisor reads every line beside its evidence and signs. Signing fingerprints the week and chains it to the week before, and anyone holding the printout can check its code on a public page.

[Watch the 3-minute demo](https://youtu.be/puYKFIuJt0I) · Built for Atlassian Codegeist 2026, Specialized Industries · Runs entirely on Forge

## Why

- In Germany, an apprentice is admitted to the final exam only if they kept the written training record, the Ausbildungsnachweis ([BBiG § 43 Abs. 1 Nr. 2](https://www.gesetze-im-internet.de/bbig_2005/__43.html)). The trainer signs it.
- In Nigeria, every SIWES student hands in an ITF logbook signed by their industry-based supervisor.
- In England, apprentices have to evidence their off-the-job training hours.

The work these pages describe usually happened in Jira and Confluence, with timestamps. The logbook is still written by hand at the end of the week, or the end of the term, and the person signing it has no way to tell what's real. Avouch writes the week from that record while it's fresh, and keeps the link from every line back to its source.

## What happens in a week

1. **Gather.** When the trainee opens the week, Avouch reads their Jira and Confluence history as them, with their own permissions: one JQL search for issues they updated, logged work on or reported, then each issue's changelog, comments and worklogs, and a CQL search for pages they contributed to, with their versions. Week bounds are local midnight in the trainee's time zone.
2. **Exclude.** Projects, spaces and items the trainee excluded are dropped before anything is stored. An excluded HR ticket never reaches storage, the agent or the supervisor, and a test searches storage for its title to prove it.
3. **Write.** Each event becomes one line with text built by code ("Moved AV-12 Checkout form validation from In Progress to Done") and a link. Hours come only from worklogs. A day with nothing recorded stays blank, with the reason printed. Leave, sickness, holidays and school days are marked as such and never count as gaps.
4. **Edit.** The trainee rewords, merges, tags lines to placement objectives and adds offline work, which is labelled Manual. A refresh adds new events and keeps every edit. A reworded line keeps its original text for the supervisor. The Rovo agent can propose rewordings, but a guard rejects any proposal that adds an issue key, link, date or number that isn't in the evidence.
5. **Submit.** Avouch creates a review work item in Jira, assigned to the supervisor.
6. **Sign.** The supervisor reads each line beside its evidence. Evidence they can't open in Jira still shows its stored title and time, with "You don't have access to this item in Jira." Signing freezes the week into a record, takes SHA-256 over its canonical JSON, links it to the previous signed week, attaches an A4 PDF in the official form layout to the review item, saves a Confluence page and issues a code like `AV-AVPB-J6W7-FMX4`.
7. **Verify.** A public page recomputes the fingerprint from storage and walks the chain. It shows the verdict, trainee, week, signer, time and fingerprint, and never the week's lines.

An hourly scheduled trigger nudges trainees on the last working day of the week, reminds supervisors and locks weeks that are late. Coordinators get a cohort view, objectives coverage counted from signed lines only, a CSV export and an end-of-placement report attested against the chain head.

## Checked on a live site

On 22 December 2026, on the Forge demo site `one-atlas-h4j6p.atlassian.net`. Misses stay in the table.

| Check | Result | Detail |
| --- | --- | --- |
| Evidence from real activity | 9 lines from 3 work items and 1 page | 3 issues created, 2 moved, 1 comment, 1 worklog of 1.5 h, a page created and edited. Every line had a working link. 5.9 s for Jira, 7.6 s in total. This ran the engine's own parsers against live REST responses with the owner's token, not through the app as a second user |
| App opens in Jira | Pass | Apps > Avouch, Allow access, Load practice term: 12 weeks for a sample trainee, 11 signed and chained |
| Sign a week | Pass | Week 12 signed at 19:33 UTC with code `AV-AVPB-J6W7-FMX4`. Verify: "This week is on record and unchanged since it was signed", week 12 of 12, chain intact |
| Tamper with a signed week | Fails as it should | The integrity drill changed one character in week 5. Code `AV-CE5N-MR42-5W6S`: "This record does not match its signature. Do not accept it.", week 5 of 12, chain broken |
| Public verification, signed out | Pass | HTTP 200 in 2.7 s on a cold start, HTML and `?format=json` |
| Hourly sweep | Pass | `sweep: 0 placements, 0 jobs, 367ms` at 16:55:59 UTC, once per installation. Each job claims a marker first, so the second run sends nothing |
| Supervisor without project access | Unit tests only | Needs a second account on the site |
| Rovo Chat with the agent | Not run on the site | The agent, its skill and six actions deploy and lint clean |
| PDF download inside Jira | Not run on the site | Rendering is covered by 9 tests offline |
| Teamwork Graph supervisor suggestion | Not run | The graph endpoint rejects API tokens, so it can only be called from inside the app |

More detail in [docs/evidence.md](docs/evidence.md).

## Try it

1. Install Avouch on a Jira site with the installation link from the Codegeist submission. Confluence and Rovo are optional.
2. In Jira, open **Apps > Avouch** and press **Allow access**.
3. Press **Load practice term**. Open **Review > week 12**, select a line to see its evidence, and press **Sign week**.
4. Paste the code into **Verify**. Then run **Settings > Run integrity drill** and check the code it shows.
5. **Practice > Build a week from my own activity** builds this week from your own Jira and Confluence history.

[docs/judges.md](docs/judges.md) has every step, including sites without Confluence or Rovo.

## How Forge is used

| Capability | What Avouch does with it | Where |
| --- | --- | --- |
| Custom UI pages | The app, under Apps in Jira and Confluence: `jira:globalPage`, `confluence:globalPage` and `global:fullPage`, one React build with client-side routes | [`manifest.yml`](manifest.yml), [`src/frontend/app.tsx`](src/frontend/app.tsx) |
| Resolvers | 56 typed resolvers. The caller always comes from Forge context, and access is checked against the stored placement, never a role sent by the browser | [`src/resolvers/index.ts`](src/resolvers/index.ts), [`src/resolvers/context.ts`](src/resolvers/context.ts) |
| Jira REST as the user | The week's JQL, changelogs, comments and worklogs | [`src/integrations/jira.ts`](src/integrations/jira.ts), [`src/core/parse.ts`](src/core/parse.ts) |
| Jira REST as the app | Placement and review work items, assignment, the signed PDF as an attachment, a comment with the code, the move to Done | [`src/resolvers/review.ts`](src/resolvers/review.ts) |
| Confluence | CQL `contributor = currentUser()` and page versions as evidence, and one page per signed week | [`src/integrations/confluence.ts`](src/integrations/confluence.ts) |
| `jira:issuePanel` | On each review work item: the week, its status, its summary and the verification code once signed | [`src/frontend/issue-panel.tsx`](src/frontend/issue-panel.tsx) |
| `rovo:agent`, `rovo:skill`, six `action`s | The logbook assistant drafts the week, finds missing days, proposes rewordings and answers supervisors from submitted weeks. It never submits, signs, excludes or deletes | [`src/actions/index.ts`](src/actions/index.ts), [`skills/logbook-week/SKILL.md`](skills/logbook-week/SKILL.md), [`src/core/guard.ts`](src/core/guard.ts) |
| Forge KVS custom entities | 12 entities with indexes for placements, weeks, objectives, proposals, reports and markers. `FAIL_IF_EXISTS` writes make sweep jobs and practice loads idempotent | [`src/storage/repos.ts`](src/storage/repos.ts) |
| `scheduledTrigger` | The hourly sweep: end-of-week nudge, signature reminders, lock and close | [`src/triggers/sweep.ts`](src/triggers/sweep.ts), [`src/core/sweep.ts`](src/core/sweep.ts) |
| `webtrigger` | The public verification page, rate limited to 30 checks a minute per caller | [`src/triggers/verify.ts`](src/triggers/verify.ts), [`src/resolvers/verify.ts`](src/resolvers/verify.ts) |
| Teamwork Graph | Suggests the supervisor from the trainee's Atlassian Team. A missing grant returns no suggestion | [`src/integrations/graph.ts`](src/integrations/graph.ts) |

`NeedsAuthenticationError` and other Forge platform errors are always rethrown, so the Allow access prompt can appear ([`mustPropagate`](src/resolvers/context.ts)).

## Who can do what

|  | Trainee | Workplace supervisor | Coordinator |
| --- | --- | --- | --- |
| See raw evidence, exclude items | own only | no | no |
| Edit and submit a week | own | no | no |
| Read a submitted week with its evidence | own | their trainees | cohort, read-only |
| Sign, return, reopen a closed week | no | their trainees | no |
| Visit record and assessment | no | no | cohort |
| Objectives and templates | no | yes | yes |
| Cohort view and export | no | their trainees | cohort |

A trainee can't be their own supervisor, and a supervisor can't open a week the trainee hasn't submitted.

## What a signature proves

On signing, Avouch freezes the week's days and lines into a record, hashes its canonical JSON (sorted keys, UTC times) with SHA-256, and stores the fingerprint with the placement's previous chain head. The code is the first 60 bits in Crockford base32. Verification recomputes the fingerprint from what's stored and walks the chain back to the start. An amendment opens version 2 while version 1 stays on record, and the verify page reports version 1 as superseded.

A match proves that an Atlassian account holding the supervisor role on this site signed exactly this content at this time, that it hasn't changed since, and that no earlier signed week was altered, added or removed. It doesn't prove that manual lines are true or who was at the keyboard.

## Forms

[`templates/`](templates) holds three built-in forms: the IHK Ausbildungsnachweis (Anlage 3b, label for label), the ITF SIWES weekly logbook and a UK off-the-job hours log. Supervisors and coordinators duplicate one and change labels, sections and bindings without code. A signed week keeps the template version it was signed on.

## Repository

| Path | Purpose |
| --- | --- |
| `src/core` | Pure logic: dates and time zones, evidence parsing, reconcile, day status, the reword guard, hashing and the chain, sign-off states, the sweep plan, print layout, practice data |
| `src/resolvers` | Forge resolvers for weeks, review, placements, cohort, reports, templates and verification |
| `src/actions` | The six Rovo actions |
| `src/integrations` | Jira, Confluence and Teamwork Graph calls |
| `src/storage` | Typed repositories over Forge KVS custom entities |
| `src/triggers` | The hourly sweep and the public verification page |
| `src/pdf` | A4 rendering with pdf-lib |
| `src/frontend` | The Custom UI app (React and Vite) and the issue panel |
| `src/shared` | The typed resolver contract shared by the backend and the UI |
| `templates` | The three built-in forms |
| `skills/logbook-week` | The Rovo skill |
| `tests` | 70 Vitest tests, including end-to-end resolver flows on in-memory storage |

## Develop

Requires Node 22 and the [Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/).

```sh
npm ci
npm run typecheck
npm test
npm run build:ui
forge lint
```

CI runs the first four on every push. To run your own copy: `forge register`, `npm run build:ui`, `forge deploy`, then `forge install`.

## Limits

- Avouch records what the site's history says. Work that left no trace is entered by hand and labelled Manual.
- A signature is an Atlassian account's action on one site. It isn't a qualified electronic signature.
- The SIWES and off-the-job labels are marked "not checked" in `templates/` until they're compared with a real logbook and a real provider form.
- Jira doesn't backdate history, so the practice term is labelled sample data everywhere it appears.
- Worklogs can be backdated in Jira. A worklog line keeps its created time beside its started time.
- An institution supervisor needs an account on the site for the cohort view. Without one they get the PDF and the verification link.
- Coordinators are set per placement. There's no site-wide coordinator screen yet.
- Teamwork Graph and `rovo:skill` are Preview features and can change.
- The public verification page is a web trigger, so the app isn't eligible for Runs on Atlassian.

## Built with

TypeScript, Atlassian Forge (Custom UI, resolvers, KVS custom entities, Rovo agent, actions and skill, scheduled and web triggers), React, Vite, pdf-lib and Vitest. Built with Claude Code.

[Privacy](PRIVACY.md) · MIT licensed, see [LICENSE](LICENSE).
