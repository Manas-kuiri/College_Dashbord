# Raghunathpur College 3.5.0

This release adds complete teacher and staff registration to the existing React + Express + MongoDB Atlas project.

- Principal and College Office can register teachers, HODs, clerks, accounts officers, librarians and examination officers. The form covers photo, addresses, contact/emergency details, qualifications, experience, appointment/joining details, professional skills, private documents and optional payroll information.
- Every new registration starts pending. Only Principal review can approve joining and login, including Principal-submitted forms. Approval verifies the latest profile revision, documents, actual joining date and department/teaching scope.
- Office can correct pending/rejected submissions. Principal corrections to approved registrations return them to pending and revoke sessions. Resubmission replaces the temporary password; its expiry starts on approval.
- Only Principal can remove ordinary staff accounts. Removal requires a reason and matching email, blocks login and ends sessions while retaining attendance, registration, documents and audit history. Office requests are denied at the API as well as the interface.
- Private files use authenticated endpoints and ownership checks. Staff can read their own registration; students and other faculty cannot read another person's HR profile or files. Directory/audit responses exclude profile fields and credentials.
- Database setup adds missing college office choices and staff collections/indexes. Existing records and older staff accounts are preserved. New staff profiles are separate from the existing payroll roster.

See [STAFF_REGISTRATION.md](STAFF_REGISTRATION.md) for the permission table and workflow. Student admissions still activate immediately through Office; student privacy, department scope and Principal attendance privacy remain in force.

## Upgrade

Stop the old server and retain a verified backup. Extract into a fresh folder, copy the existing `.env` and preserve the existing `.college-backup-key` (or equivalent private environment value) for encrypted backups. In the folder containing `package.json`, run:

```powershell
npm install
npm run db:setup
npm run dev
```

Keep the same database name. Do not run `setup:principal` again for an existing installation. Setup from v3.4 preserves completed password changes; installations predating v3.4 also receive its one-time security migration. The current password-only release clears obsolete authenticator enrollment data. All new registrations require the updated frontend and API together.

## Verification

The release was checked with the full API logic suite, React DOM workflows, backup safety suite, TypeScript and a production build. Exact check totals are recorded in `README.md`.

The API suite uses an explicit MongoDB test double. The real MongoDB process is blocked in this build environment (`open: Operation not permitted`); Atlas connectivity, engine-level transactions/indexes and a full Database Tools backup/restore were not exercised here. No live college database was accessed or modified. Browser screenshot review was not performed; check the forms at desktop/mobile widths during deployment acceptance.
