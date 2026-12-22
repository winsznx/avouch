# Evidence

What has been run for real, with numbers. Anything not yet run says so.

## A real week, from real Jira and Confluence activity

On 22 December 2026, on the Forge demo site `one-atlas-h4j6p.atlassian.net`, the owner's account created three work items in project MOBL, moved two from To Do to In Progress, commented on one and logged 1.5 hours on another. It also created a page in space MD and edited it once.

Avouch's evidence engine ran against the site's live REST responses for the owner's week (21 to 27 December, America/New_York):

| | Count |
|---|---|
| Work items found by the week's JQL | 3 |
| Events: created | 3 |
| Events: status moved | 2 |
| Events: comment | 1 |
| Events: worklog | 1 (5400 seconds) |
| Events: page created | 1 |
| Events: page edited | 1 |
| Lines produced | 9, each with a working link |
| Gather time | 5.9 s Jira, 7.6 s total, from outside Atlassian's network |

The full rows are in `docs/gate-zero.md`.

Not yet run: the same week built inside the app with `api.asUser()`, the owner's count of lines they edited and events they say were missed, and the exported PDF.

## A signed and verified week

Not yet run. It needs the second account (the supervisor) on the dev site. To be recorded: submit time, sign time, fingerprint, verification code, the public verdict, the Confluence page, export time.

## A deliberate blank

The practice term leaves Wednesday of week 6 blank on purpose. The signed record carries "No recorded activity on Wednesday ... Add what you did, or mark the day as leave, holiday or school." and the agent's refusal text is "Nothing is recorded for Wednesday. I can't write that day for you." The test suite checks both. The agent's refusal in Rovo Chat is not yet recorded.

## A deliberate tamper

Covered by the test suite and by the Integrity drill in the app. In tests, changing one character of week 5 flips the verdict from match to mismatch, breaks the chain, and Restore brings the match back. The in-app run with times is not yet recorded.

## Public verification

The web trigger serves the verification page signed out: HTTP 200, `text/html`, 2.7 s for a cold call, verdict "No signed week has this code." for an unknown code.

## The SIWES comparison

Waiting on photos of the owner's ITF logbook. Until then every SIWES label is marked "not checked" in `templates/siwes.ts`.

## The outside tester's install

Not yet run.
