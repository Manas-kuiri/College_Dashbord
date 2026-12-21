# Raghunathpur College 4.0.0 — College workspaces

This release extends the Atlas project with 14 role-scoped workspaces. Run `npm run db:setup` before starting the upgraded server. It adds the workflow collection/indexes and an idempotent snapshot of each active student's known current enrollment. It does not reconstruct unknown past semesters or replace accounts.

Authentication uses account email/ID and password only. Database setup clears legacy authenticator enrollment and recovery-code data while preserving account passwords and college records.

## Included workflows

| Area                    | New behavior                                                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tasks and notifications | Role/department-scoped pending-work queues, overdue items, assigned tasks and acknowledgements. Notifications stay inside the portal.                                                                           |
| Class-period attendance | Explicit complete roster marking, publication, own-student percentages, reviewed corrections and historical attendance after promotion.                                                                         |
| Bulk registration       | CSV/Excel template, row validation, per-person photo uploads, expiring preview, atomic commit and one-time temporary credentials. Maximum 20 rows per batch.                                                    |
| Semester registration   | Course credits, core/practical/elective selection, next-semester review, enrollment snapshots and a published failed-result backlog list.                                                                       |
| Examinations            | Institution-defined grading/attendance policy, applications, eligibility review, unique seating, marks entry, independent verification, publication and audited corrections.                                    |
| Documents               | Office verification and Principal issue/revoke; real PDF certificates, admit cards and photo student IDs with QR validity checks. Student ID has a wallet-size front and reverse.                               |
| Staff leave             | Working-week/holiday policy, annual entitlement, pending reservations, overlap prevention and separate-author approval.                                                                                         |
| Payroll                 | Accounts draft, independent Principal review, approved private employee PDF payslips and protected Principal records.                                                                                           |
| Timetable               | Dated substitutions, extra periods and cancellations; approval checks effective teacher, class and room conflicts.                                                                                              |
| Library/equipment       | Physical barcodes/unit codes, issue/return, loss/damage, repair/maintenance and allocation tracking alongside existing catalogues.                                                                              |
| Student support         | Scholarship/placement checklists, evidence links, case assignment, interview/resolution dates and restricted grievance handling. Original application approval remains separate.                                |
| Online fees             | Optional Razorpay adapter, queued provider calls outside retryable transactions, signed capture confirmations, duplicate prevention, confirmed partial/full refunds and bank-settlement reconciliation records. |
| Insights                | Scoped attendance, exam and pending-work metrics plus CSV exports.                                                                                                                                              |
| Operations              | Backup-age/stalled-job checks, restore-drill evidence records, institutional result staging export, explicit public-notice publication/withdrawal and production PWA installation.                              |

## Permissions retained

- No open signup. Office admits students immediately without Principal approval; every student sees only their own personal records.
- Office and Principal can submit complete staff registrations. Principal approves joining and alone removes ordinary staff portal access.
- Teacher and HOD academic operations enforce their department, batch and subject scope on the server.
- Students cannot read staff attendance or payroll. Principal attendance remains private to its owner; current/former protected Principal records are excluded from other accounts' HR views.
- Existing password change, encrypted backup and audit mechanisms remain in force. New temporary credentials are random 16-character passwords and require a change on first login.

## Design and organization

Workflow services are separated under `backend/server/work/`, authenticated routes under `backend/server/routes/`, shared action definitions under `lib/workspace.ts`, and React screens/forms under `frontend/features/work/`. Forms use labels, keyboard-accessible controls, visible errors, explicit attendance selections and optimistic concurrency checks. The new workspace offers Bengali/English navigation, primary actions and common form labels; legacy screens and some explanatory text retain their original language.

PDFs use bundled Latin/Bengali fonts and a QR renderer. Public QR verification exposes document validity, not the student's identity. Private API responses and PDFs remain network-only in the PWA. Offline public notices may be stale; withdrawal takes effect online immediately and on disconnected devices after their next successful refresh.

## Validation

Validated on Node.js 24.19.0:

- `npm run typecheck` — passed, including the new API test source.
- `npm run build` — passed. Excel import is lazy-loaded; its vendor chunk still exceeds Vite's 500 kB warning threshold.
- `npm run test:logic` — 394 existing API logic checks passed.
- `npm run test:workspace` — 254 workspace API logic checks passed.
- `npm run test:ui` — 188 existing DOM UI checks passed across eight suites.
- `npm run test:workspace:ui` — 17 workspace DOM UI checks passed.
- `npm run test:backup` — 7 encryption/restore-guard checks passed without a database connection.

Database logic tests use an isolated test double; they do not establish real Atlas transaction/index behavior. UI tests use a DOM environment, not a complete browser. A Bengali PDF was also rendered and visually checked. The real MongoDB test engine could not run in the restricted development environment; no real Atlas, gateway, bank or backup restore was exercised.

## Integrations that need college setup

Live payment delivery, real Atlas behavior, an encrypted backup/restore drill and deployment load must be tested in the college's staging environment. Gateway keys, HTTPS webhook registration, worker scheduling and backup destinations are institution-owned configuration. No live money transfer or external message was sent during development.

This release does not automatically publish to DigiLocker/NAD, send SMS/WhatsApp/email, calculate statutory payroll/taxes, transfer salaries, synchronize bank statements, apply university promotion rules, automate backlog re-examination admission, or verify physical staff presence. The institutional result CSV is a staging format requiring authorized onboarding and mapping. Case tracking does not silently approve a scholarship or grievance. Approved payslips are not treated as paid bank transactions.

See [UPGRADE_4_0_BN.md](UPGRADE_4_0_BN.md) for installation and phased rollout, [INTEGRATIONS_4_0.md](INTEGRATIONS_4_0.md) for external setup, and [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md) for key preservation and guarded restore.
