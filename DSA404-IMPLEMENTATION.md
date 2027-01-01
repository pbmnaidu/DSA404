# DSA404 workflow updates

## Custom sheets

Open **Custom Sheets** to create a named sheet. Enter one problem per line using
the following format, then save and follow the sheet in Settings or from the
custom sheet page.

```text
Arrays | Two Sum | https://leetcode.com/problems/two-sum/ | Easy
```

Topics, titles, HTTP(S) links and difficulty are required. A sheet supports up
to 500 problems. Edit an inactive sheet to change its contents. Following it
again reconciles matching problems with the saved plan. Guest sheets are stored
in the browser; signed-in sheets use Supabase.

## Deployment

Apply the three migrations dated 20270101 in order before deploying the app.
They create the custom sheet, review queue and UX event tables with row-level
security. Existing legacy Love Babbar plan selection is moved to Core404 when
loaded; the old plan is retained as a saved snapshot.

## Review and completion

Use Review to queue a problem and choose a due date. Reminders are opt-in and
depend on browser notification permission. A successful code run confirms
execution only. Completion is self-reported and does not use hidden tests.
Submission links are optional and separate from problem links.

## Measurement and checks

Signed-in activity records task starts, review completions, execution outcomes,
resource opens and sheet follows. Events omit code, titles and URLs. Recording
is best effort and guests are excluded. Use a privileged analytics connection
to aggregate events by day and event type. Compare task starts and review
completions over time and calculate execution failures divided by all execution
outcomes. Review adherence also requires comparing completed reviews with
scheduled due reviews.

Run the TypeScript check, focused tests and production build before release.
The sheet link audit checks structural mappings and identifies search links;
it does not verify external availability. Manually check representative
destinations and test keyboard, screen-reader and phone layouts before release.
