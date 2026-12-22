# Testing Avouch, click by click

Takes about five minutes. You need a Jira Cloud site where you can install apps. Confluence and Rovo are optional.

## Install

1. Open the installation link from the Codegeist submission and pick your site.
2. Approve the scopes. The README lists each scope with its reason.
3. In Jira, open the **Apps** menu and choose **Avouch**. The first time, Forge shows **Allow access**. Press it. Avouch reads your Jira and Confluence history as you, with your own permissions, so it needs that consent once per person.

## The one-minute path

1. On the first screen press **Load practice term**. It writes a twelve-week sample placement for "Sample trainee", with you as supervisor and coordinator. Eleven weeks are signed and chained and one is waiting for your signature.
2. You land on **signed week 5** in the SIWES weekly layout. Every practice screen shows "Practice data. Sample trainee, sample weeks." and practice evidence shows a "Sample" chip where a link would be.
3. Switch between **Line by line**, where each line has its evidence, and **As printed**. Press **Download PDF** to get the A4 page with the fingerprint and verification code.
4. Open **Verify** and paste the code, or open the verification URL from the PDF in a signed-out window. Expected: "This week is on record and unchanged since it was signed." and "week 5 of 12, chain intact".
5. Open **Settings** for the practice placement and press **Run integrity drill**. It changes one character in stored week 5. Check the code again: "This record does not match its signature. Do not accept it." Press **Restore** and it matches again.
6. Open **Review**. Week 12 is waiting. Open it, read a line's evidence, and press **Sign week**.
7. Week 6 has a blank Wednesday with its reason, and week 9 has a public holiday that counts in no late, missing or density figure. **Objectives** shows which placement objectives have signed evidence.

## Build a week from your own activity

1. Go to **Practice** and press **Build a week from my own activity**. Avouch starts a real placement for you and reads this week's Jira and Confluence history as you.
2. If you have no activity this week, the editor offers **Create three practice work items**. Pick a project. Avouch creates three items labelled `avouch-practice` as you, moves two and comments on one, then rebuilds the week from those real events.
3. Each line links to the work item or page it came from. Try exclude, edit, merge, tag an objective, **Add offline work** (it shows the Manual chip) and the day actions.
4. To submit, set a supervisor in **Settings**. A trainee can't sign their own week, so this needs a second account on the site.
5. **Practice > Remove practice data** deletes the sample placement and, after a confirm, the labelled work items.

## Rovo

Open Rovo Chat, choose **Avouch logbook assistant**, and try "Draft my week" or "What did I forget this week?". Ask it to write a blank day and it answers "Nothing is recorded for Wednesday. I can't write that day for you." Suggestions land in the week editor as proposals with Accept and Reject.

## Sites without Confluence or Rovo

- **No Confluence.** Avouch runs on Jira alone. The enrolment form says "Signed weeks are saved as PDFs on the review item." and gathering reads Jira only.
- **No Rovo.** Every screen works. **Ask Avouch** in the editor says Rovo isn't available on this site.

## Clean up

**Practice > Remove practice data**, then uninstall from **Apps > Manage apps**.
