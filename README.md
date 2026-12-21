# Raghunathpur College — MongoDB Atlas edition

React 19 + TypeScript dashboard, Node.js/Express 5 API, and the official MongoDB Node.js driver. Version **4.0.0** adds 14 role-scoped workspaces for daily tasks, period attendance, semester registration, examinations, certificates and student IDs, staff leave, reviewed payslips, timetable changes, physical library/equipment tracking, student support, bulk registration, online fees, reporting and operations. Existing admissions, Principal staff approval, private attendance and security remain available. This downloadable Atlas project is separate from the earlier hosted Cloudflare/D1 site.

Start with [UPGRADE_4_0_BN.md](UPGRADE_4_0_BN.md) for the Bengali upgrade and rollout sequence, [RELEASE_NOTES_4_0.md](RELEASE_NOTES_4_0.md) for changes and validation, and [INTEGRATIONS_4_0.md](INTEGRATIONS_4_0.md) for payment, backup, PWA and institutional export configuration. Existing workflows are documented in [STAFF_REGISTRATION.md](STAFF_REGISTRATION.md) and [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md).

**Requirements:** Node.js **24.14.0 or newer**, npm, and a MongoDB Atlas cluster. The database must support transactions (Atlas does). No MongoDB password belongs in React code.

## Deploy with Vercel and Render

The repository is a monorepo with separate `frontend/` and `backend/` source folders. Shared modules and the npm lockfile stay at the repository root. Both hosting projects use the repository root so frontend and backend imports resolve consistently. `render.yaml` defines the API service; `vercel.json` builds the frontend and forwards `/api/*` requests to that service.

1. Deploy the repository to Render using the Blueprint in `render.yaml`. In the Render service settings, add `MONGODB_URI` and `MONGODB_DB`. Set `APP_ORIGIN` to the exact Vercel production origin (for example, `https://your-project.vercel.app`) and set `TRUST_PROXY=1`. Add Razorpay credentials only if online payments are enabled. Complete the documented database setup (`npm run db:setup`) against the production database before opening the portal.
2. Deploy the same repository to Vercel with the repository root as the project root. `vercel.json` builds and publishes `dist/client`; its `/api/*` rewrite targets `https://raghunathpur-college-api.onrender.com`.
3. If Render gives the service a different hostname, update the rewrite destination in `vercel.json` to that exact HTTPS hostname and redeploy Vercel. If Vercel gives the project a different production origin, update Render's `APP_ORIGIN` to match it exactly and redeploy/restart the Render service.
4. Check `https://<your-vercel-domain>/api/health`. A healthy response is `{"ok":true}` after the database setup is complete.

The API service also builds the frontend as part of the shared root build, but Vercel serves the public frontend in production. Render's free service can sleep when idle, so the first API request after inactivity may take longer while it wakes.

বাংলায় চালানোর নির্দেশনা: [START_HERE_BN.md](START_HERE_BN.md).

## Complete staff registration (3.5.0)

| Action                                                              | College Office | Principal                       |
| ------------------------------------------------------------------- | -------------- | ------------------------------- |
| Submit complete teacher/staff form with photo and private documents | Yes            | Yes                             |
| Correct pending/rejected registrations                              | Yes            | Yes                             |
| Approve joining and assign department/batches/subjects              | No             | Yes                             |
| Correct an approved registration                                    | No             | Yes; requires reapproval        |
| Remove staff portal access                                          | No             | Yes; retains historical records |

Open **ACCESS & PEOPLE → Staff registration**. The form includes personal/contact details, present/permanent addresses, emergency contact, qualifications, employment experience, appointment/joining details, academic or office skills, photo/signature/documents and optional payroll information. Every submission starts **pending**, including forms submitted by Principal. Approval happens separately under **Accounts & approvals** with complete-profile review and confirmed joining date. Temporary credentials expire seven days after approval and require a personal password change.

New `RC-EMP-…` references identify staff registrations. Office cannot approve or remove accounts; server-side checks enforce this. Principal removal revokes access and sessions while preserving registration, files, attendance and audit history. Staff can read their own private form in **My profile**; students cannot access staff registration data. Existing accounts keep working without invented profile details. The legacy payroll roster remains separate. See [STAFF_REGISTRATION.md](STAFF_REGISTRATION.md) for full behavior and limits.

## Security and data integrity update (3.4.0)

- Principal, legacy Super Administrator and former Principal accounts with private attendance cannot be reset, reassigned or suspended by another portal administrator. Password recovery remains an owner-terminal operation. Portal staff entry cannot create a second Principal.
- New/reset passwords require **12–128 characters**. Office admissions generate a **random 16-character temporary password**, with a capital first letter and no name/DOB-derived portion. Temporary passwords expire after **7 days** and must be changed before college data is accessible.
- Existing users keep their current credentials for the upgrade sign-in, then choose a new password. New hashes use versioned PBKDF2-SHA256 with 600,000 iterations; legacy hashes remain verifiable and upgrade at successful sign-in.
- Retrying the same payment request returns its original receipt. UPI, bank and card entries require a unique transaction reference. Voids retain the actor, time, reason and audit event. The original fee collection screen records payments already received. Version 4.0 adds a separate optional online gateway with signed confirmations, refunds and reconciliation.
- Once marks exist, an exam's semester, subject and maximum marks are locked. Marks changes are audited. Historical reports use the recorded semester; missing legacy metadata is labelled for review rather than assigned to the student's current semester.
- `db:backup` creates encrypted archives including private documents and audit records. `db:restore` only accepts a new, empty database and verifies collection counts. Scheduling and a real restore drill must be configured by the server owner.

### Upgrade an existing Atlas installation

1. Stop the old server and take a verified Atlas/database backup before changing the installation.
2. Extract the new ZIP into a **fresh folder**. Copy your existing `.env` beside `package.json`; keep the same `MONGODB_DB`.
3. Preserve the existing `.college-backup-key` or equivalent private key environment value for encrypted backups. **Do not replace it if you need to restore existing archives.**
4. From the new project folder run:

```powershell
npm install
npm run db:setup
npm run dev
```

Setup adds workflow, staff profile/file collections, indexes and missing office choices, records a current enrollment snapshot, and applies pending security migrations without deleting college records or replacing stored passwords. The security migration disables and clears legacy authenticator enrollment and recovery-code data, revokes existing sessions, and requires existing users to choose a new password at their next login. All roles use account email/ID and password only. Repeating setup does not reset a completed password change.

For a first upgrade from 3.3 or earlier, setup creates the private backup key. Back it up separately. The portal refuses startup until security and v4 workspace setup have completed. **Do not run `setup:principal` again for an existing college.** Open the URL printed by the server, normally **http://localhost:5173**.

## Staff and Principal attendance (3.3.0)

| Login                                                                  | Personal daily attendance                                                          | Access to other people's staff attendance                                                                                                                                                          |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Teacher, HOD, College Office, Accounts, Librarian, Examination Officer | **My attendance** → check in, check out, monthly history and personal CSV download | None                                                                                                                                                                                               |
| Principal                                                              | **My attendance**; visible only to this account                                    | **Staff attendance report** across departments/offices, with date, department, search, status filters and filtered CSV download; all Principal accounts and private Principal records are excluded |
| Legacy Super Administrator                                             | Own attendance only                                                                | No staff report or Principal attendance access                                                                                                                                                     |
| Student                                                                | Existing student class attendance remains available                                | No staff attendance page or API access                                                                                                                                                             |

**Daily workflow:** open **CAMPUS HOME → My attendance**, select **Check in for today** when arriving and **Check out for today** when leaving. The dashboard welcome banner also has a **My attendance** shortcut for staff. Times and the attendance day are set by the server in **Asia/Kolkata (IST)**, regardless of the computer's timezone. Check-out closes the day's entry. Requests retried or submitted from two tabs retain the first recorded timestamps. Staff cannot mark another person's attendance, backdate, edit or delete entries; Principal reports are read-only.

History is selectable by month; today's check-in action stays separate from the selected history month. Attendance pages refresh once a minute while visible, on window focus and through their own **Refresh attendance / Refresh report** buttons. A tab left open across midnight must refresh before submitting. Checkout is available until midnight IST on the same day; a missed checkout stays unrecorded. **Not marked** means no check-in was submitted, not an automatic absence. Recorded duration is elapsed check-in/check-out time, not payroll-approved hours. This is a self-reported register; it does not verify physical location or biometric identity.

Principal attendance uses a separate private flag that cannot be changed through the API. Records made while Principal remain private even after a later role change. Current Principal accounts are omitted from reports, and another Principal cannot view their records. Staff attendance lives in its own `staff_attendance` collection; it is never added to student responses, general dashboard exports or shared audit feeds. Access checks run on the server for every request. Privacy applies between portal accounts; the owner of the database/server still controls its underlying storage.

The report includes approved staff who existed on the selected date and recorded non-private entries for staff who have since been suspended. Recorded entries retain the name, role and department at check-in. Private Principal days are excluded from rows, totals and downloads. Older dates without records do not reconstruct previous employment/approval status.

Implementation is separated into `frontend/features/attendance/` (screens, request hook and styles), `lib/staff-attendance.ts` (shared types/time formatting) and `backend/server/staff-attendance.ts` (authorization and records). The endpoints are `GET/POST /api/staff-attendance` for personal attendance and Principal-only `GET /api/staff-attendance/report`. Both private reads and writes use a consistent transaction snapshot; the unique database index provides a second duplicate-entry safeguard. The legacy SQLite importer still expects the original version 2.4 tables; it does not require a staff attendance table in old backups.

## Campus interface update (3.2.0)

The college photograph now fills the complete login viewport, including behind the sign-in panel. It is no longer confined to a left-side image card. Choose **Campus garden** or **College entrance** using the photo buttons. Both photographs and the college emblem are bundled under `frontend/public/branding/`; source links and image dimensions are recorded in its README. The higher-resolution garden view is the default. Images remain at their original source resolution.

The sign-in panel uses a lightly translucent white surface, clear field borders and restrained typography. At the default browser text size, desktop form labels, inputs and the primary button are **14px**, descriptions **14–15px**, supporting text **12–13px** and the form heading **28px**. Mobile inputs are **16px** to avoid unwanted browser zoom. Headings use medium/semibold weights; body text uses regular weight. Text sizes use `rem` units and the layout can scroll without shrinking the form.

Every authenticated role gets a shared campus welcome banner, role-appropriate navigation shortcuts, a subtle campus background, consistent cards and tables, and clearer sidebar selection, hover and keyboard-focus states. Student shortcuts open personal progress and the calendar. Other roles get personal attendance and permitted calendar/event shortcuts. The dashboard uses 13–14px navigation/body text, 15px panel titles, 20px page titles and 22–26px numerical summaries at the default text size. Long semester names wrap at a smaller size. The mobile menu supports Escape to close it, and theme choices expose their selected state.

The nine-role login, student admission email/legacy ID support, password visibility, sign-in help and disabled-account setup state are preserved. Photo selection does not clear credentials or submit the form. Slow photo motion, entrance transitions and hover effects respect reduced-motion preferences and the pause button. Authentication, account-creation rules and department/student data restrictions are unchanged.

Login components and styles live in `frontend/features/auth/`. Shared photography and emblem frontend/components/styles live in `frontend/components/ui/`, with asset metadata in `lib/branding.ts`. Dashboard presentation is isolated in `frontend/components/dashboard/dashboard.css`, and `WorkspaceHero.tsx` supplies the shared role-aware welcome section.

For this archive, use [the **4.0.0 upgrade instructions**](UPGRADE_4_0_BN.md), including `db:setup`.

## 1. Configure MongoDB Atlas

1. Create your project and cluster in [MongoDB Atlas](https://cloud.mongodb.com/).
2. Create a **database user**. This is different from your Atlas website login. Give the runtime user read/write access to `raghunathpur_college`. The one-time setup also creates collections, validators and indexes, so run setup with a database owner for this database if your runtime user lacks schema-management privileges. You can then use a restricted read/write user in the app.
3. Add your computer's current public IP to the project's **Network Access / IP access list**. If you later deploy the server, allow that server's outgoing IP instead. Avoid opening database access to every IP as a permanent setting.
4. On the cluster choose **Connect → Drivers → Node.js**, and copy the `mongodb+srv://...` connection string.
5. Replace the password placeholder with the database user's password. Percent-encode reserved characters in the username/password (`@`, `:`, `/`, `?`, `#`, `%`, etc.). Use the cluster hostname supplied by Atlas.

Reference: [Atlas connection guide](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/) and [Node driver guide](https://www.mongodb.com/docs/drivers/node/current/get-started/).

## 2. Open the correct project folder

Extract the ZIP. Open **the inner `raghunathpur-college` folder containing `package.json`** in VS Code. Then open Terminal → New Terminal.

For example, in PowerShell:

```powershell
cd "C:\Users\manas\OneDrive\Desktop\raghunathpur-college (1)\raghunathpur-college"
Get-ChildItem package.json
npm install
Copy-Item .env.example .env
```

Use the actual extraction path on your computer. If `Get-ChildItem` cannot find `package.json`, you are in the wrong folder. Keep this edition in a fresh folder; do not merge old `node_modules`, Wrangler scripts or lockfiles into it.

Edit `.env` in VS Code:

```dotenv
MONGODB_URI=mongodb+srv://YOUR_DB_USER:YOUR_URL_ENCODED_PASSWORD@YOUR_CLUSTER.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=raghunathpur_college
PORT=5173
APP_ORIGIN=http://localhost:5173
TRUST_PROXY=0
```

Use the **real Atlas URI**, not the example hostname. Keep `.env` private and out of Git. Never use a `VITE_` prefix for secrets. Only `.env.example`, with placeholders, is included in the ZIP.

## 3. Initialize and start a new college database

```powershell
npm run db:setup
npm run setup:principal
npm run dev
```

The first command creates collections, schema validators, indexes, departments, semester templates and private encryption keys. It is safe to repeat and does not create sample students. It does not use Wrangler and does not ask about SQL migrations.

The Principal command asks for a name, login email and password in the terminal. Password input is hidden. It refuses to replace an existing Principal or legacy Super Administrator. There is no shared/default login or web-based first-admin setup.

Open **http://localhost:5173**. Choose **Principal** and enter your chosen email/password (12–128 characters). Use the exact hostname configured in `APP_ORIGIN`.

If you already have college data, use the migration instructions below **before** `db:setup`; the importer deliberately requires an empty destination.

## 4. Normal college workflow

### Principal / Super Administrator password recovery

If you know your current password, sign in and open **ACCOUNT → Change password**. Enter the current password and the new password twice, then choose **Update password**.

If you forgot your password or login email, run this from the project folder on the server owner's computer with the existing `.env`:

```powershell
npm run reset:admin
```

Choose the account number from the list of existing approved administrators. The list shows each account's login email and role. Enter a new 12–128 character password twice; hidden input is normal. Sign in using the displayed email, selected role and new password. `setup:principal` does not reset an existing account.

Recovery requires working database access using `.env`. It changes the selected administrator's password, clears temporary-password restrictions, revokes that account's sessions and records an audit event in one transaction. It does not change login emails, roles, approval status or college records. Only a salted password hash is stored. There is no public password-recovery endpoint. Existing login rate limits still apply (up to 15 minutes). Principal account recovery is never delegated to another portal administrator.

### Daily workflow

- **Principal:** registers staff, approves joining, assigns departments/batches/subjects, manages college setup/finances and closes enrolment after an Office-verified leaving request. Only Principal can remove ordinary staff accounts. Legacy Super Administrator retains existing administration and finance access, but cannot use the new staff registration/review/removal workflow.
- **College Office (clerk):** submits complete staff registrations for Principal approval, registers new students through the complete admission form, maintains permitted profile details, collects fees, handles certificates and campus allocations, and records/verifies leaving applications.
- **HOD / Teacher:** sees and updates only permitted academic records in the assigned department, semester batches and subjects. HOD also sees their department team.
- **Accountant:** fee collection, balances, expenses and payroll-related records. Student admission documents are private.
- **Librarian:** catalogue and circulation. **Exam Officer:** examinations, results and academic operations allowed by the existing role policy.
- **Student:** sees only their own profile, fees, attendance, applications and current department/semester academic data. They can submit their own coursework and applications. Shared college notices, library catalogue, calendar and opportunities remain available.

### Daily progress, attendance, calendar and events (3.1.0)

| Login                           | Workflow                                                                                                                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Student                         | Open **Daily progress** or **My attendance**. Select a report date to see your attendance, subject/activity, completion, feedback and next steps. Use **College calendar** for holidays and **Events & functions** for upcoming, past or cancelled functions. |
| Teacher                         | Use **Mark attendance** for the daily register, then **Daily progress → select student → Add progress** for classwork, homework, presentations or practical work. Only assigned batches and subjects are editable.                                            |
| HOD                             | Update attendance and progress within the department. Under **College calendar**, publish or edit holidays/events for your own department. College-wide entries are read-only.                                                                                |
| Principal / Super Administrator | Review daily progress across departments. Publish college-wide or department-specific holidays and events, including multi-day entries.                                                                                                                       |
| College Office                  | Publish non-holiday events and functions with venue, organizer and details. Holiday publication remains with the Principal and department HODs.                                                                                                               |
| Other staff                     | Read the calendar and events from the sidebar. Their existing role permissions remain in effect.                                                                                                                                                              |

Progress records are private to the student and authorized academic staff. A date/subject/activity has one update per student; edit an existing entry instead of creating a duplicate. The student, batch, date, subject and activity remain fixed during an edit. Completion is the teacher's assessment of that activity, not an exam grade. Teacher/HOD assignment checks run on the server for both existing and proposed records.

Student attendance remains **one status per student per day**, shared by class teachers and HODs; it is not a separate attendance record per subject. The monthly rate includes Present and Late in the numerator and all recorded days (including Excused) in the denominator. “Not marked” is not absence. New attendance entries retain batch and updater metadata; legacy entries without a batch retain their existing student-level visibility. Student pages refresh once a minute while visible and on window focus. Every login also has a manual refresh button. Teachers' unsaved student-register drafts are not overwritten by automatic refresh. Personal staff check-ins are a separate feature, described above.

The calendar has a real Monday–Sunday month grid, previous/next month, a month picker, Today, date selection, category/scope filters and multi-day entries. Dates and times use IST. Shaded weekends are not automatically official holidays: the Principal/HOD must publish actual approved holidays. No assumed holiday list is seeded. Students see college-wide entries and their own department's entries, excluding staff-only items. Teachers/HODs see college-wide and their department's entries; central office roles may view all departments for coordination. Cancelled entries can be displayed explicitly, and events include an archive of past functions.

No public registration exists. Staff accounts start pending and require Principal review. **New students do not require Principal approval:** their admission email (Gmail or another valid email) becomes their login ID. Email addresses are trimmed, lowercased and unique across college accounts. Office receives a login slip containing the email and generated initial password after saving the admission.

The initial password has **16 random letters/numbers**, begins with a capital letter, expires after 7 days and must be changed at first sign-in. It is no longer derived from the student's name or date of birth. The student chooses a personal password of 12–128 characters before opening the dashboard. An expired temporary password needs a new authorized reset.

Download the login slip and hand it privately to the student. Only a salted hash is stored; the password cannot be retrieved later. Students use the college-issued password, not their Gmail account password. There is no Google sign-in or automatic email delivery. Existing students' passwords and previously issued `RC-STU-...` IDs work for the upgrade sign-in, followed by the required password change. New email-based IDs follow an authorized email edit; changing a profile's name or date of birth does not regenerate its password.

The admission form retains photograph, signature, personal/guardian/emergency details, present/permanent addresses, previous qualifications, supporting documents, admission number, batch and fees. Optional sensitive fields remain optional.

The default directory includes 19 academic department templates, from Bengali through BCA, plus Central Library. BCA has six semester templates; other default undergraduate programmes have eight. **The Principal should configure the actual programmes offered and their durations before real admissions.** These are editable templates, not an assertion of the college's current sanctioned courses. School class names such as UKG and Class 1–12 are rejected as college batches; prior school qualifications remain valid admission history.

### Leaving college

A student submits a **College leaving** application, or Office records a signed paper application with its receipt reference and identity verification. Office verifies it; Principal then explicitly confirms removal. This is separate from an ordinary temporary **Leave** request.

Removal archives the student as `Left college`, suspends portal access, revokes all sessions and releases active hostel/transport allocations in one transaction. Profiles, marks, payments, loans and documents are retained. Profile edits, account review and semester progression cannot reactivate a departed student.

## Project layout

| Path                                                                                                                                                                                                          | Purpose                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `frontend/src/main.tsx`, `frontend/src/styles.css`                                                                                                                                                            | React entry point and dashboard styles                                    |
| `frontend/components/dashboard/`, `frontend/components/ui/`                                                                                                                                                   | Shared dashboard and UI components                                        |
| `frontend/features/`                                                                                                                                                                                         | Feature-level React screens and forms                                     |
| `lib/`                                                                                                                                                                                                        | Shared types, catalogue definitions, permissions and validation metadata  |
| `backend/server/index.ts`, `backend/server/app.ts`                                                                                                                                                            | Express startup, HTTP adapter and production API                          |
| `backend/server/api.ts`, `backend/server/routes/`                                                                                                                                                                             | Request dispatch, transaction boundary and API endpoints                  |
| `backend/server/accounts.ts`, `backend/server/access.ts`, `backend/server/security.ts`                                                                                                                                                | Account administration, scopes and authentication                         |
| `backend/server/school.ts`, `backend/server/college.ts`, `backend/server/college-records.ts`                                                                                                                                          | College workflows and record validation                                   |
| `backend/server/admissions.ts`, `backend/server/student-files.ts`, `backend/server/student-leaving.ts`                                                                                                                                | Registration, private uploads and leaving workflow                        |
| `backend/server/staff-attendance.ts`, `lib/staff-attendance.ts`                                                                                                                                                       | Private staff attendance policies, records, types and time helpers        |
| `backend/db/index.ts`, `backend/db/schema.ts`                                                                                                                                                                                 | MongoDB connection pool, repository, transactions, validators and indexes |
| `backend/scripts/`                                                                                                                                                                                                    | Database setup, private Principal provisioning and offline migration      |
| `tests/`                                                                                                                                                                                                      | UI regressions, API logic tests and real MongoDB integration suite        |

The included frontend and API are upgraded together. Payment submissions now require `requestId`; electronic payments also require `reference`. Update any separately maintained client to send these fields. Public account DTOs never expose password hashes. MongoDB stores nested profiles, record data and assignment arrays as native BSON objects/arrays. The repository encodes selected fields into the existing service DTO format; SQL is not used by the running app.

Staff registration uses `lib/staff-registration.ts` for shared form metadata/types; `backend/server/staff-registration.ts`, `staff-validation.ts`, `staff-access.ts` and `staff-files.ts` separate workflow, validation, permissions and private uploads. `/api/staff` and `/api/staff-files` are authenticated endpoints. Shared attachment UI lives in `frontend/features/files/`.

## Transactions and private files

Every API mutation runs in a MongoDB transaction with snapshot reads and majority writes. A shared write-gate document serializes college mutations, preventing cross-document write skew in fee balances, capacity allocation and access changes. Repository operations are queued within each session because the driver does not support parallel transaction operations. This conservative approach suits a single-college deployment; high-volume multi-college operation would need partitioned locking and load testing.

Photos/signatures are limited to **2 MB**, other documents to **5 MB**, with content-signature validation. Private bytes live in `student_file_data`, separate from indexed `student_files` metadata. Both commit together. Each file is below MongoDB's 16 MB document limit. Authenticated downloads check current ownership; there are no public file URLs. Staff registrations use separate `staff_profiles`, `staff_files` and `staff_file_data` collections with the same file limits. Include **all profile, metadata and byte collections** in backups; the supplied encrypted backup command includes them. Large media should use a separately designed object-storage/GridFS workflow; this version intentionally enforces the existing small-file limits.

Sessions use hashed opaque tokens, HttpOnly/SameSite cookies and eight-hour expiry. Expired sessions are rejected immediately regardless of TTL cleanup timing. Password changes and access revocations invalidate sessions. API writes check origin, field names and current role. Production HTTPS sets Secure cookies through `APP_ORIGIN`.

## Existing version 2.4 data: optional offline migration

**Keep the old project and a complete backup.** Atlas does not automatically receive data from `.wrangler/state`. For a fresh project without records, skip this section.

1. Finish migrations through `0005` in the old project and open its portal once so the college catalogue is initialized. Stop that app before making a consistent backup. Preserve SQLite's WAL files when applicable; preferably export a consistent database backup with a SQLite tool.
2. Obtain the actual college `.sqlite` database from the local D1 state or a verified SQLite backup. An SQL text dump is not a SQLite database file; restore that dump into a separate SQLite file first. Do not point the importer at an unrelated database.
3. In the new project's `.env`, choose a **new empty database name**, such as `raghunathpur_college_import`. Do not run `db:setup` or Principal provisioning first. The importer initializes schema itself and refuses a destination with existing records.
4. If there are uploads, export their original bytes from the old private R2/local storage and prepare `files.json`, mapping every `student_files.id` to its exported file path. Example:

```json
{
  "existing-upload-uuid": "exports/student-photo.png",
  "another-upload-uuid": "exports/marksheet.pdf"
}
```

Paths are relative to `files.json`, or absolute Windows paths with JSON escaping. Include every stored upload, including unattached uploads. The importer rejects missing/size-mismatched files rather than silently losing them.

5. Run:

```powershell
npm run db:import -- "C:\college-backup\college.sqlite" "C:\college-backup\files.json"
```

Omit the second path only when there are no uploads. IDs, login IDs, password hashes, assignments, fees and audit history are preserved. Active sessions and login-attempt counters are intentionally not copied, so everyone signs in again. The source is read-only. Destination data and file bytes import together in a transaction. If a very large import exceeds transaction resource limits, it fails rather than committing a partial migration; arrange a staged migration before switching a large live installation.

After a successful import, run `npm run db:setup` to apply the security migration and create private keys. Then check record counts, existing logins, permissions and sample documents before switching over. The old Cloudflare deployment remains on its own database until deliberately retired.

## Production build and hosting

```powershell
npm run build
npm start
```

One Express server serves `dist/client` and `/api`. Deploy on a **Node.js host with outbound access to Atlas**. Atlas hosts the database, not the React/Express application. This edition is not a Cloudflare Worker or static-only deployment.

Set private server environment variables on the host:

- `MONGODB_URI`, `MONGODB_DB` as above.
- `APP_ORIGIN=https://your-college-domain.example` — the actual public origin.
- `PORT` — your host's assigned port.
- `HOST=0.0.0.0` when required by the hosting platform; local default is `127.0.0.1`.
- `NODE_ENV=production`.
- `TRUST_PROXY=1` only behind a controlled, single reverse proxy; otherwise leave it `0`. Adjust the trust policy for a different proxy topology before deployment.

Use HTTPS, restricted Atlas database access and scheduled backups. Run schema setup as an owner task before serving users. Never publish `.env`, encryption key files, database backups or file-export manifests. Preserve the keys in private persistent storage across releases. See [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md).

## Troubleshooting

| Symptom                                            | Action                                                                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENOENT ... package.json`                          | Open the inner folder containing `package.json`, then rerun npm.                                                                                     |
| Placeholder connection-string message              | Edit `.env`; replace every `YOUR_...` placeholder with real Atlas connection details.                                                                |
| Authentication failed                              | Use the **database user's** credentials, not the Atlas website password; check password encoding.                                                    |
| Server selection timeout / IP blocked              | Check Atlas IP access list, active cluster, outgoing network/firewall and SRV DNS resolution.                                                        |
| `querySrv ENOTFOUND`                               | Recopy the cluster hostname from Atlas. Do not use the example hostname.                                                                             |
| Schema/index permissions error                     | Run setup with database-owner privileges for this database, then use a runtime read/write account.                                                   |
| No Principal login                                 | Run `npm run setup:principal`; there is no public signup or default password.                                                                        |
| Origin rejected                                    | Open the exact URL in `APP_ORIGIN`; restart after changing `.env`.                                                                                   |
| Port already used                                  | Change both `PORT` and the port in `APP_ORIGIN`, then restart.                                                                                       |
| Install-script warning for esbuild                 | Review `npm install-scripts ls`. If your npm supports it, approve `esbuild` and run `npm rebuild esbuild`. Do not approve unrelated scripts blindly. |
| `ERR_UNSUPPORTED_ESM_URL_SCHEME` / Wrangler output | You are likely running the old edition. This project uses `node --import tsx` and has no Wrangler setup script.                                      |
| Import destination not empty                       | Select another empty database name. The importer never deletes existing college records.                                                             |

`mongodb-memory-server-core` is a development test dependency. Its binary is needed only for `npm test`; ordinary Atlas operation does not start a local MongoDB server.

## Verification

```powershell
npm run typecheck
npm run build
npm run test:ui
npm run test:logic
npm run test:backup
npm test
```

- `test:ui`: React workflow checks, including complete staff registration, approval/removal permissions, failed-save recovery, retry-safe payments, first-login password change, historical semester reports and the existing login/admission/attendance/calendar flows.
- `test:logic`: API/service checks using an explicit in-memory MongoDB test double, covering ownership, department restrictions, Principal privacy, payment retries/rollback, exams, password enforcement, recovery and legacy SQLite import. This does not verify the MongoDB storage engine.
- `test:backup`: **7 checks** for authenticated encryption, tamper/wrong-key detection, output overwrite protection, forbidden restore destinations and incomplete-restore startup protection. These tests do not run `mongodump` or `mongorestore`.
- `npm test`: the same API workflows against an isolated real MongoDB 7 replica set. It may download a development test binary. It overrides Atlas configuration and does not use live college data.

TypeScript, build, UI, API logic and backup safety checks passed for 3.5.0. The real MongoDB process could not start in this workspace (`open: Operation not permitted`, exit 100). **Atlas connectivity, real transaction/index behavior, a full Database Tools restore and production load have not been verified here.** Run the real suite on a suitable machine and complete a separate Atlas test/restore drill before a live rollout. Browser screenshot verification of this release was not performed; review the updated forms at desktop and mobile widths.
# College_Dashbord
