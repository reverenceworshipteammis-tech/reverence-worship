# Mobile experience audit

The mobile entry point is `/app`. The comparison uses the navigation in
`src/components/admin-shell.tsx`, mobile role checks in `src/lib/mobile-access.ts`,
and the mobile screens and route handlers. Surface area depends on the signed-in role.

| Area | Mobile experience | Scope and remaining differences |
| --- | --- | --- |
| Dashboard and notifications | Photo header, unread notices, performance and quick actions | Department summaries stay in the role workspace. The bell shows the latest loaded unread items. The count includes older unread items. |
| Performance | Date filters, score cards, contribution totals and records | Failed requests show a retry option instead of zero scores. |
| Permission requests | Scope, status, search, submission and review | Available actions follow the permission response. Date fields stack on narrow phones. |
| Discipline | Overview, attendance, requests, records, plans, settings and probation | Sections wrap. Member search filters the attendance display. Saving still includes the whole roster. Use the portal for full administration. |
| Forms | Search by title, available forms, submissions and results | Form design and department reporting use the web tools. |
| Music | Search and open playlists, download playlist images, browse songs by title or artist, follow listening links and add songs with permission | Playlist editing and worship team administration use the portal. |
| Bible | Shared web reader, book and chapter navigation, search, versions and bookmarks | Visibility follows the Bible permission. |
| Chats | Recent and earlier messages, read-only state and message composer | Advanced conversation and moderation tools are in the portal. |
| Announcements | Search loaded titles and bodies, view notices and create with permission | Search covers the fetched list. Full administration uses the portal. |
| Finance and contributions | Event goals, recent payments and personal contribution records | Payment processing and full reporting use the portal. |
| Profile | Account details, roles, push preferences, notification history, installation and sign-out | Push behavior requires a supported device and server configuration. |
| Family, parent, users, probation, social fellowship, intercession, action plans, permissions and settings | Role-based links under **More → Role workspace** | These use web pages and may require a separate web sign-in. |

## Verification

Chrome checks used simulated mobile responses at 320, 390 and 430 CSS pixels.
The checks covered the 12 main mobile screens, notification dismissal, switching
Discipline sections, opening a permission form, music pagination and search,
and a failed performance request followed by a successful retry.

Live role-specific data, privileged changes, payment operations, physical keyboards,
device push delivery and signed-in web portal flows were outside these checks.
Before release, check real member and department accounts on iOS Safari and Android
Chrome, including landscape mode, increased text size and the on-screen keyboard.
