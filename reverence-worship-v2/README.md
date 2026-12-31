This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Quiz comments

Quiz forms include an optional comment before submission. Comments are saved with the response, shown in response review, and included in response exports; they do not affect quiz marks.

## Correcting previous quiz marks

After deploying the short-answer and paragraph whitespace grading fix, back up the target database and run `npm run forms:reconcile-whitespace-marks` against it to preview corrections. Run `npm run forms:reconcile-whitespace-marks -- --apply` to save them. The command can be rerun safely; it changes only answers newly matching under the whitespace rule, preserving other grades and release settings. Manually reviewed submissions, submissions without question snapshots, and inconsistent grades are skipped and counted for manual review.

Multiple-choice grids award an equal share of their points for each correct answer when partial points are enabled; incorrect answers do not cancel correct ones. Checkbox and checkbox-grid deductions are unchanged. To correct earlier results, back up the target database, then run `npm run forms:reconcile-grid-marks` to preview and `npm run forms:reconcile-grid-marks -- --apply --backup=<new-file-path>` to save. The required new backup file contains original scores and grades; keep it private. The command is safe to rerun and preserves other marks and release settings. It skips manually reviewed submissions, missing snapshots, inconsistent grades, and submissions whose form was updated after submission because historical settings were not saved; those require manual review.

If partial points are independently confirmed to have been enabled for a specific skipped submission, add `--confirmed-partial-submission=<id>` to the preview and apply commands. This bypasses only the historical setting check for that submission.

## Annual membership commitments

Open **Intercession â†’ Forms â†’ Manage â†’ Create form â†’ Templates â†’ Annual commitment**. Set the year, member fields and editing permissions. Add the description and extra questions with the existing builder, preview, and publish. Submitting the form records the member's commitment; there is no separate terms or acceptance section. Duplicate a previous commitment to prepare the following year.

Members use their existing accounts to review prefilled information and submit their commitment. Submitted profile information, answers, and submission times are preserved independently of later profile or form changes. **My Results â†’ My annual commitments** opens a member's history. **Reports â†’ Annual membership commitments** shows accepted and pending members, reminders, and Excel/PDF exports.

To let members choose their membership in a commitment question, select **Membership type** from the question type menu. A new question starts with three bilingual answer choices mapped to **Permanent**, **Non-Permanent**, and **Partner**. You can edit the answer wording and use the dropdown beside each answer to change its mapping. The question starts optional; the administrator can turn on **Required**. One unconditional question can control membership per form. On submission, a selected answer updates a signed-in member's account in the same transaction as their response and commitment. An unanswered optional question leaves the member's current type unchanged. The profile membership field shows the current type; the question supplies the new type. Translated labels are independent of stored membership values. The submitted snapshot and audit record preserve the choice and any change. Other editable profile fields are applied on submission too.

Before deploying this version, run `npm run db:deploy`, then `npm run build`. The database migration adds the annual commitment records without changing existing membership enum values. `npm test` runs the regular regression suite. To run the database concurrency and history checks in an isolated schema using PowerShell:

```powershell
$env:RUN_COMMITMENT_DATABASE_TEST = '1'
npx tsx --test tests/membership-commitment-database.test.ts
Remove-Item Env:RUN_COMMITMENT_DATABASE_TEST
```

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Email delivery

Copy the SMTP variables from `.env.example` into `.env` for local development and into the hosting provider's environment settings for production. `SMTP_HOST` and `SMTP_FROM` are required. When `SMTP_USER` is set, `SMTP_PASSWORD` is also required.

For Gmail, use `smtp.gmail.com`, port `587`, `SMTP_SECURE=false`, and a Google App Password rather than the normal account password. Set `APP_URL` to the deployed application URL so email action links work, and set `CRON_SECRET` so queued-email retries can run.

After changing environment variables, restart or redeploy the application. Then open **System Settings â†’ Notifications** to:

- verify email-delivery configuration;
- send a test email to the signed-in administrator;
- retry queued email deliveries;
- inspect queued and failed delivery counts.

## PWA phone notifications

The installed mobile app can receive account-specific Web Push notifications on Android and on iPhone Home Screen apps. Generate one VAPID key pair with `npx web-push generate-vapid-keys`, then add these Vercel environment variables for Production, Preview, and Development:

```text
NEXT_PUBLIC_VAPID_PUBLIC_KEY=the generated public key
VAPID_PRIVATE_KEY=the generated private key
VAPID_SUBJECT=mailto:worshipteamkicukiro@gmail.com
```

Run `npm run db:deploy` before the deployment so the `web_push_subscriptions` table exists. After deployment, each user opens **Profile** in the installed app and chooses **Enable notifications**. The browser always asks the user for permission; it cannot be enabled automatically.

Tapping a community-message push notification opens the installed app at that chat message. If the message is no longer available, the app opens the chat instead.

When a community message becomes visible in chat, its unread notification is marked as read and its matching web-push alert is dismissed.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
