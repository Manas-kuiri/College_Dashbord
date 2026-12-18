# Raghunathpur College 3.4.0

This release completes the five verified audit fixes, adds account security and supplies owner backup/recovery tooling. It upgrades the downloadable React + MongoDB Atlas project. The earlier hosted Cloudflare/D1 site is separate.

## Audit fixes

| Issue                                                                                              | Result                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another administrator could reset a Principal's password and impersonate private attendance access | Protected current/legacy/former Principal accounts reject portal resets and access changes; trusted owner recovery remains available. Portal entry cannot grant Principal status. |
| Editing an exam maximum/semester after marks could produce impossible results                      | Exam semester, subject and maximum are locked after marks exist. Marks changes/deletion are audited. Existing inconsistent marks show “Needs review”.                             |
| Retrying a payment could create two ledger entries                                                 | Request IDs persist across UI retries; server matching returns the same receipt. Unique electronic transaction references and database indexes add safeguards.                    |
| Promotion relabelled old attendance/results with the new semester                                  | Historical reports use attendance/exam/mark metadata. Missing legacy semester information is explicitly labelled.                                                                 |
| Voided payments lacked actor/time history                                                          | Receipt, CSV and audit retain the person, timestamp and reason. Repeating the same reversal does not create another audit entry.                                                  |

## Account security

- Office admissions generate 16 random alphanumeric characters with a capital first letter. Passwords no longer include name or DOB information.
- Staff-issued and reset credentials expire after seven days. Users must choose a 12–128 character personal password before college data is available.
- The one-time upgrade signs existing users out and requires a personal password change after their next credential check. Existing email/legacy IDs remain valid.
- Password hashes are versioned PBKDF2-SHA256 at 600,000 iterations. Legacy hashes remain compatible and rehash on successful login.
- Principal/admin/accountant roles require a time-based authenticator. Other roles can opt in. Secrets are encrypted at rest; recovery codes are hashed and single-use; used TOTP steps cannot be replayed.
- Password and MFA changes revoke old sessions as appropriate. Password/MFA attempts share account and IP throttles. No public signup is added.
- Owner CLI recovery is available through `reset:admin` and `reset:mfa`; portal accounts cannot use it to impersonate another Principal.

## Owner backup operations

- `db:backup`: encrypted archive with authenticated collection-count metadata, private uploads and audit records; portal writes pause during the dump.
- `db:restore`: full authentication before database access, new empty destination only, record-count verification and incomplete-restore guard.
- A Windows Task Scheduler guide, private key preservation steps and restore checklist are included in `BACKUP_AND_RECOVERY.md`.
- Schedules, offsite storage, Atlas managed backups and live restoration are owner configuration steps, not actions performed by this ZIP.

## Upgrade requirements

Stop the old app, keep a verified backup and extract into a fresh directory. Preserve `.env` and existing key files/environment values, then run:

```powershell
npm install
npm run db:setup
npm run dev
```

Existing users sign in with their current credentials, choose a new password and complete required MFA. Save recovery codes. Do not run `setup:principal` again. New installations use the instructions in `START_HERE_BN.md` or `README.md`.

Any separately maintained payment client must send a UUID `requestId` and, for electronic payments, a transaction `reference`. Exact retries must reuse the same ID and payload. There is no automatic deduplication of two independently entered cash transactions after closing/reloading the form. Existing receipts are not silently rewritten or deleted.

New exam rules prevent further corruption; they do not reconstruct a maximum/semester already overwritten before this release. Old records without enough reliable metadata require authorized review. The update adds accurate report grouping, not a complete university curriculum/enrollment-history engine.

## Verification and remaining deployment work

- 336 API/service logic checks with a MongoDB test double.
- 169 React DOM workflow checks.
- 7 backup safety checks.
- TypeScript and production build passed.

The real MongoDB test process was blocked by the build environment (`open: Operation not permitted`, exit 100). Real Atlas connectivity, engine-level transaction/index behavior, a full Database Tools restore, production load and browser screenshot review remain to be verified on the deployment infrastructure. No live college database was accessed or changed while preparing this release.

Online payment-gateway collection/webhooks, university-specific CGPA rules, biometric/GPS attendance, automated notifications and full production monitoring are not added in 3.4.0. Existing payment screens record money already received, and staff attendance is self-reported. These separate integrations need the college's operational rules and service configuration.
