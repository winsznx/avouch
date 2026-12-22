# Avouch

Avouch writes a trainee's weekly logbook from their real Jira and Confluence work, and the supervisor signs it.

**Install link:** added on submission day, once Sharing is on for the production build.
**Film:** added on submission day.

Built for Codegeist 2026, category Specialized Industries. Runs entirely on Atlassian Forge: no external backend, no outbound calls outside Atlassian.

## See it work in one minute

1. Open **Avouch** from the Apps menu in Jira and press **Allow access** the first time.
2. Press **Load practice term**. You land on signed week 5 of a twelve-week sample placement, printed in the SIWES weekly layout, with the evidence behind every line.
3. Copy its verification code and open **Verify**, or open the public verification link from the PDF in a signed-out window. It says "This week is on record and unchanged since it was signed."
4. Go back to **Practice** and press **Build a week from my own activity**. Avouch reads this week's Jira and Confluence history as you and turns each event into one line with its link. If you have no activity this week, it offers to create three practice work items for you and rebuilds from those.

`docs/judges.md` has the same path click by click, including scope approval and what happens on a site without Confluence or Rovo.

## Who does what

| | Trainee | Workplace supervisor | Coordinator |
|---|---|---|---|
| See raw evidence, exclude items | own only | no | no |
| Edit and submit a week | own | no | no |
| Read a submitted week with its evidence | own | their trainees | read-only, cohort |
| Sign, return, reopen a closed week | no | their trainees | no |
| Visit record and assessment | no | no | cohort |
| Define objectives, edit templates | no | yes | yes |
| Cohort view and export | no | their trainees | cohort |

Every resolver checks the stored placement against the caller's `accountId` from Forge context. Nothing is authorised from a field the browser sends.

- **Trainee.** Opens the week, finds it already assembled from what Jira and Confluence recorded. Removes what they don't want shown, adds offline work marked Manual, marks leave, sick, holiday or school days, tags lines to the placement's objectives, and submits. A day with no evidence stays blank with its reason. The Rovo agent can suggest rewordings, which arrive as proposals to accept or reject. The original text and evidence stay attached.
- **Supervisor.** Gets a review work item in Jira and an inbox in Avouch. Reads each line beside its evidence, sees a summary ("22 lines. 18 from evidence, 4 manual. 31.5 hours from worklogs. Wednesday blank: no recorded activity."), then signs or returns it with a comment. A supervisor doesn't need access to the trainee's Jira project. Evidence they can't open still shows its stored title and time, with "You don't have access to this item in Jira." Signing fingerprints the week, chains it to the one before, attaches the PDF to the review item and saves a Confluence page.
- **Coordinator.** Sees the whole cohort: weeks signed, late, missing, evidence density, hours, objectives evidenced. Adds visit records and exports a CSV with verification codes and one combined PDF per trainee.

## Where each judging criterion shows

| Criterion | Where to look |
|---|---|
| Technological implementation | The week built from your own activity. Jira changelog, comments and worklogs, Confluence page versions, a Rovo agent with a skill and six actions, an hourly scheduled trigger, a public web trigger, custom entity storage, and a tested fingerprint chain |
| Design | Week editor, sign screen and the printed page. Every screen has loading, empty, error and success states. The editor and sign screen work at 375 px for supervisors signing on a phone |
| Potential impact | `docs/evidence.md`, the three real forms in `templates/`, the duty below |
| Innovation | A supervisor signs a page built from evidence. Blank days stay blank. Anyone holding the printout can check it with a code |
| Presentation | The film: one trainee, one Friday, end to end |

### The duty

German apprentices must keep a signed Ausbildungsnachweis to be admitted to the final exam (BBiG § 43 Abs. 1 Nr. 2). Nigerian SIWES students submit an ITF logbook signed by an industry-based supervisor. UK apprentices must evidence off-the-job training hours. Trainees say "Most students leave it till the last week and forget the details", and off-the-job hours are "difficult to calculate and prove retrospectively". Avouch writes the week while it is fresh, from the record the workplace already keeps.

## Forge modules

| Module | Key | What it does |
|---|---|---|
| `global:fullPage` | `avouch-page` | The whole app, one Custom UI page with client-side routes |
| `jira:issuePanel` | `avouch-review-panel` | On each review work item: week status, the summary strip, verification code |
| `rovo:agent` | `avouch-assistant` | "Avouch logbook assistant" with five conversation starters |
| `rovo:skill` | `logbook-week` | The writing procedure in `skills/logbook-week/SKILL.md` |
| `action` x6 | `get-week-evidence`, `get-week-lines`, `find-missing`, `propose-lines`, `get-trainee-day`, `list-unlogged` | Every action reads the caller from Forge context. None of them signs, submits, excludes or deletes |
| `scheduledTrigger` | `hourly-sweep` | Friday nudge, signature reminders, locking and closing weeks. Each job claims a marker with `FAIL_IF_EXISTS`, so duplicate runs do nothing |
| `webtrigger` | `verify-page` | The public verification page, HTML or `?format=json`, rate limited |

## Scopes

| Scope | Why |
|---|---|
| `storage:app` | Placements, weeks, objectives, proposals and markers in the custom entity store |
| `read:jira-work` | Search the trainee's week and read changelogs, comments and worklogs |
| `write:jira-work` | Create review and placement work items, comment, assign, attach the signed PDF, move to done, create practice items |
| `read:jira-user` | The viewer's time zone, display names, the supervisor picker |
| `search:confluence` | Find pages the trainee contributed to with CQL |
| `read:page:confluence` | Read page versions |
| `read:space:confluence` | Space picker and space lookup for signed pages |
| `write:page:confluence` | Save each signed week as a page |
| `read:confluence-content.summary` | Space keys in search results |
| `read:graph:user:atlassian`, `read:graph:team:atlassian` | Suggest the supervisor from the trainee's Atlassian Team. A missing grant just returns no suggestion |

Rovo and Teamwork Graph calls run as the user. Evidence is only ever read as the trainee, in the trainee's session. The hourly sweep never reads work activity.

## How it works

### Evidence engine (`src/core`)

- `gather` runs one JQL search, `issuekey in updatedBy(...)` plus worklog-author and reporter clauses, then reads each hit's changelog, comments and worklogs, and finds Confluence pages with `contributor = currentUser()` and reads their versions. The week's bounds are local midnight in the placement's time zone, so a trainee in Lagos on a site set to UTC gets the right days.
- Each event has a stable id from source, object and event, so a refresh never duplicates.
- `applyExclusions` drops excluded projects, spaces, items and single events before any text is stored. Excluded events are never written to the week, never sent to the agent and never shown to anyone else.
- `toLines` makes one line per event with text built by code: "Moved AV-12 Checkout form validation from In Progress to Done". Hours come only from worklogs.
- `reconcile` merges a refresh into an edited week: new events become lines, edits are kept, vanished events are flagged.
- `dayStatus` gives each day Worked, Blank with a reason, Leave, Sick, Public holiday, School day or Rest day. Off days never count as gaps.
- The reword guard rejects any proposal with a work item key, link, number or date that isn't in the line's evidence, and anything over 280 characters.

### Sign-off chain

On signing, Avouch freezes the week's days and lines into a `SignedRecord`, takes SHA-256 over its canonical JSON (sorted keys, UTC times), and stores the fingerprint with the previous signature's fingerprint as `prevHash`. The verification code is the first 60 bits in Crockford base32, `AV-XXXX-XXXX-XXXX`. Verification recomputes the fingerprint from stored content and walks the chain to the placement's head. Changing one character anywhere breaks it, and the tests prove that. An amendment opens version 2 as a draft while version 1 stays on record, and the verification page reports version 1 as superseded.

What a match proves: an Atlassian account holding the supervisor role on this site signed exactly this content at this time, the content is unchanged since, and no earlier signed week was altered, added or removed.

### Forms as data

`templates/` holds three built-in forms: the IHK Ausbildungsnachweis (Anlage 3b, label for label), the ITF SIWES weekly page and an off-the-job hours log. Supervisors and coordinators duplicate one and edit labels, sections and bindings without code. Signed weeks keep the template version they were signed on.

## Evidence

See `docs/evidence.md` and `docs/gate-zero.md`.

## Run the tests

```sh
npm ci
npm run typecheck
npm test
npm run build:ui
forge lint
```

CI runs the first four on every push. 64 tests cover the engine, the chain, the guard, the sweep, the templates, the PDF, and the resolver flows on in-memory storage.

To deploy your own copy: `forge register`, `npm run build:ui`, `forge deploy`, `forge install`.

## AI tools used

Claude Code wrote the code with the owner, from the owner's PRD.

## Limits

- Avouch records what the site's history says. Work that left no trace is entered by hand and labelled Manual.
- A signature is an Atlassian account's action on this site. It is not a qualified electronic signature. A match doesn't prove the work happened as written, that manual lines are true, or who was at the keyboard of the signer's account.
- An institution supervisor needs an account on the site for the cohort view. Without one they get the PDF and the verification link.
- Jira doesn't backdate history, so the practice term is labelled sample data.
- The SIWES and off-the-job labels are marked "not checked" in `templates/` until they are read against a real logbook and a real provider form.
- Teamwork Graph and `rovo:skill` are Preview features and can change. The graph is used only to suggest a supervisor.
- Worklogs can be backdated in Jira. A worklog line keeps its created time beside its started time.
- Coordinators are set per placement. There is no site-wide coordinator role screen.
- Not yet verified inside a browser on a Forge site: the page render, Rovo Chat with the agent, PDF download from the iframe, the issue panel. Gates 4 and 5 were verified against live site data through REST, not yet through the app as a second user.
