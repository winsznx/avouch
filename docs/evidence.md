# Evidence

What has been run for real, with numbers. Anything not yet run says so.

Everything below ran on 22 December 2026 on the Forge demo site `one-atlas-h4j6p.atlassian.net` (Jira and Confluence), app ID `e19227aa-5b2b-4b09-9801-1908ec3bdbb7`, Forge CLI 16.2.0 on Node 22.

## A week from real Jira and Confluence activity

The owner's account created three work items in project MOBL, moved two from To Do to In Progress, commented on one and logged 1.5 hours on another. It also created a page in space MD and edited it once. Avouch's evidence engine then ran against the site's live REST responses for the owner's week (21 to 27 December, America/New_York):

| | Count |
| --- | --- |
| Work items found by the week's JQL | 3 |
| Events: created | 3 |
| Events: status moved | 2 |
| Events: comment | 1 |
| Events: worklog | 1 (5,400 seconds) |
| Events: page created | 1 |
| Events: page edited | 1 |
| Lines produced | 9, each with a working link |
| Gather time | 5.9 s Jira, 7.6 s total, from outside Atlassian's network |

The rows it produced:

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

The worklog sorts first because its started time is an hour before the work item was created. That's a backdated worklog, and the line keeps the worklog's created time beside its started time.

This used the owner's API token over REST, not `api.asUser()` inside Forge. The JQL, CQL and parsers are the same code. The as-user permission check, where an item the trainee can't see stays absent, needs a second account.

## Inside the app

Recorded in the [demo film](https://youtu.be/puYKFIuJt0I):

| Step | Result |
| --- | --- |
| Open Apps > Avouch in Jira, Allow access | The page loads inside Jira with the trainee, supervisor and coordinator screens |
| Load practice term | 12 weeks for "Sample trainee", 11 signed and chained, week 12 waiting |
| Sign week 12 | Signed at 19:33 UTC. Code `AV-AVPB-J6W7-FMX4` |
| Verify that code | "This week is on record and unchanged since it was signed." Week 12 of 12, chain intact |
| Settings > Run integrity drill | Changed one character in stored week 5 |
| Verify week 5's code, `AV-CE5N-MR42-5W6S` | "This record does not match its signature. Do not accept it." Week 5 of 12, chain broken |
| Week 6 | Wednesday blank: "No recorded activity", in the summary strip and on the printed form |

## Public verification, signed out

The web trigger serves the verification page with no Atlassian session: HTTP 200, `text/html`, 2.7 s on a cold start, verdict "No signed week has this code." for an unknown code. `?format=json` returns the same verdict as JSON.

## Hourly sweep

`forge logs` shows `sweep: 0 placements, 0 jobs, 367ms` at 16:55:59 UTC, once for each installation (Jira and Confluence). Each job claims a marker with `FAIL_IF_EXISTS` before it runs, so the second run can't send a nudge or reminder twice.

## Tests

70 Vitest tests in 8 files, run in CI on every push:

- Evidence: event ids, exclusions, reconcile after edits, time zones that differ from the site's, day status.
- Chain: canonical hashing, the code format, a one-character change or a removed week breaking verification, version 1 staying on record after an amendment, and each status allowing only its own actions.
- Guard and sweep: rejected rewordings, blank-day refusals, sweep jobs and their markers.
- Print and PDF: layout of all three forms, "Signed late", A4 page size and page breaks.
- Resolvers end to end on in-memory storage: a trainee refused as their own supervisor, an excluded HR ticket absent from storage, the agent and the supervisor view, sign then verify by code, a supervisor kept out of a draft, evidence the supervisor can't open, the practice term with drill, restore and removal, and consent errors reaching the Allow access prompt.

## Not yet run

- Rovo Chat with the Avouch agent on the site, including its refusal to write a blank day.
- The PDF download from inside Jira.
- A second account as supervisor, including the "You don't have access to this item in Jira" note on a project they can't browse.
- The Teamwork Graph supervisor suggestion. The graph endpoint answers "API tokens are not supported for TWG endpoint" (HTTP 401), so it can only be called from inside the app.
- An install on a second site through the sharing link.
- Comparing the SIWES and off-the-job labels with a real logbook and a real provider form. Until then they're marked "not checked" in `templates/`.

## Decisions

- **One row per week.** A week's lines and evidence live in one entity row, so a signature fingerprints one consistent snapshot. A week of 40 lines is about 20 KB, well under the value limit.
- **Chain order.** `prevHash` is the placement's chain head at the moment of signing, so the chain follows signing order. An amendment is a new version of the same week, and the verify page reports the older version as superseded.
- **`app.rovo`.** `forge lint` validates it server-side: a `tag` of at most 8 characters, a `description` of at most 100, and `keywords` totalling at most 50 characters.
- **Runs on Atlassian.** `forge eligibility` reports the app as not eligible because a web trigger can send data out. The public verification page needs the web trigger, so it stays.
- **Bonus prize.** Best Agents. Teamwork Graph ships but couldn't be verified on the site, so it isn't claimed.
