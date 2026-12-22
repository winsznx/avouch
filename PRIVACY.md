# Privacy

Avouch runs entirely on Atlassian Forge. It has no servers of its own and sends no data outside Atlassian.

## What Avouch stores

Avouch keeps its data in Forge storage on the site where it's installed:

- Placements: the trainee, supervisor and coordinator Atlassian account IDs and display names, dates, working days, time zone and the chosen form.
- Weeks: the lines of each logbook week, with the title, time and link of the Jira or Confluence item each line came from, plus edits, comments and signatures.
- Objectives, visit notes, reports, exclusions and templates entered in the app.

Evidence is read from Jira and Confluence as the signed-in user, so Avouch only sees what that user can already see. Projects, spaces and items a trainee excludes are dropped before anything is stored.

## What leaves the site

The public verification page answers one question for a code: whether the signed week matches, with the trainee's name, week, signer, time and fingerprint. It never shows the week's lines.

## Deleting data

Uninstalling Avouch deletes its Forge storage. Within the app, a placement and its weeks can be deleted from Settings, and "Remove practice data" deletes all sample data.

## Contact

Open an issue at https://github.com/winsznx/avouch/issues.
