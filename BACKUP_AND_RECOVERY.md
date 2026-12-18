# Backup and recovery — Raghunathpur College 3.5

These are server-owner commands. The portal cannot download a full database backup, reset another Principal's credentials or disable another user's authenticator. A backup includes private student/staff documents, HR/payroll information, password hashes and Principal attendance, so keep it accessible only to authorized server owners.

## One-time preparation

1. Run `npm run db:setup` against the intended college database. It creates private `.college-auth-key` and `.college-backup-key` files if this is the first security setup. It refuses to replace a missing authenticator key when enrolled users exist.
2. Preserve both files in a separate private recovery location. The auth key decrypts authenticator secrets; the backup key decrypts `.rcbackup` archives. Neither file is included in those archives. `.env` and the application source must also be preserved separately.
3. On Windows, restrict the project, temporary folder and backup folder using the owner's filesystem permissions. POSIX file modes do not replace Windows ACLs. On a hosted server, use private persistent storage or secret environment variables; do not store keys only in an ephemeral release directory.
4. Install the official [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools) on the server and make `mongodump` and `mongorestore` available in PATH. These are separate from Node/npm and from MongoDB Compass. Use a Tools version compatible with your cluster.
5. Use a database user permitted to read all source collections. Restore additionally needs permission to create/write the new destination and initialize its indexes/validators. Runtime read/write access is not automatically sufficient for owner recovery operations.

Check the Tools installation:

```powershell
mongodump --version
mongorestore --version
```

Alternatively, add the actual executable paths to `.env`, quoting spaces:

```dotenv
MONGODUMP_PATH="C:/Program Files/MongoDB/Tools/100/bin/mongodump.exe"
MONGORESTORE_PATH="C:/Program Files/MongoDB/Tools/100/bin/mongorestore.exe"
AUTH_KEY_FILE="C:/CollegeSecrets/.college-auth-key"
BACKUP_KEY_FILE="C:/CollegeSecrets/.college-backup-key"
```

Use your installed paths. If changing key-file paths, move the **existing keys** to those locations first. Advanced hosting can supply `AUTH_ENCRYPTION_KEY` and `BACKUP_ENCRYPTION_KEY` as private 64-character hexadecimal environment values instead. Never place either in `VITE_` variables, a repository, the browser or a public download.

## Create an encrypted backup

Run from the project directory containing `.env`:

```powershell
npm run db:backup -- "D:\CollegeBackups"
```

The output names the unique timestamped `.rcbackup` file. No existing backup is overwritten. The command acquires a maintenance lease, temporarily rejects portal mutations with HTTP 503, dumps the database and encrypts the archive with AES-256-GCM. Authentication covers the collection-count manifest too. Private file bytes and metadata are both included. Staff profiles and attachments (`staff_profiles`, `staff_files`, `staff_file_data`) are included automatically. After restoring an older archive with the current app, run `npm run db:setup` on the restored test instance to add missing office choices before acceptance checks. Temporary plaintext and connection-config files are removed when the command finishes normally or catches an error.

Do not run setup/import scripts, another app version, Compass edits or any other direct database writer during the backup. The maintenance lease protects requests through this version's API; it cannot freeze external writers. An abrupt process/host termination may leave private temporary files for the owner to clean. The lease expires after about two minutes if renewal stops, so a crashed command does not leave portal writes blocked indefinitely.

Sessions, login-attempt counters and operational `system` documents are excluded. Restored users sign in again. All college/account audit collections and private records are retained. The archive contains raw database records, not the filtered CSV seen in a dashboard. Downloaded CSVs are useful reports and do not replace a database backup.

The destination should be on a filesystem supporting hard links (ordinary NTFS/ext4 volumes do). Prefer an owner-controlled local folder, then securely copy the completed file to independent storage. A removable/cloud folder that does not support this operation can fail; the command reports failure instead of claiming a completed backup. Never keep the only recovery key on the same disk as the only backup.

## Schedule on Windows

First complete one manual backup and the restore drill below. Scheduling is not enabled automatically by this project.

In **Task Scheduler → Create Task**:

- Run as the trusted server owner, with a daily trigger outside busy college hours. The computer must be awake; the task must have Atlas network access.
- **Program/script:** the full path to `node.exe` (use `Get-Command node` to find it).
- **Add arguments:** `--import tsx scripts/db-backup.ts "D:\CollegeBackups"`
- **Start in:** the project directory containing `package.json` and `.env`, without surrounding quotation marks.
- Choose **Do not start a new instance** if the task is already running. Review Last Run Result and confirm a new backup file after the first scheduled run.

Set monitoring/retention appropriate to the college and periodically restore a copy. This release does not automatically upload backups, delete old archives, send alerts or configure Atlas snapshots. If your Atlas deployment offers managed backups, enable and test them separately through Atlas; their availability and retention depend on the deployment.

## Restore safely into a new database

Keep the portal on its current live database. Use the backup's matching backup key and a **new, empty** database name, for example:

```powershell
npm run db:restore -- "D:\CollegeBackups\college-YOUR-FILENAME.rcbackup" raghunathpur_restore_test
```

The command:

1. Decrypts and authenticates the entire archive before connecting to MongoDB. A wrong key or altered archive fails before any restore begins.
2. Rejects the currently configured database, the archive's source database, MongoDB system databases and any destination with existing collections.
3. Creates an incomplete-restore guard, restores into the new namespace without `--drop`, compares collection counts and initializes the current schema/indexes.
4. Removes the guard only after success. On failure, the partial destination stays isolated for inspection. Startup and normal setup refuse a database with that guard. Retry with a different new name; do not remove the guard to bypass a failed restore.

The live `.env` is not changed. The command does not connect the portal to the restored database or overwrite live records. A database owner may inspect/remove a failed test database later after confirming it is not used; no automatic deletion is performed.

## Required restore drill

Create a separate copy of the app with a separate port/origin and its `.env` pointing to the restored **test** database. Preserve the backup's matching `.college-auth-key` so existing authenticators can decrypt; keep the matching backup key for future recovery. Never expose the test instance publicly with live personal data.

Confirm:

- Source/restore record counts match; the command verifies every collection count recorded in the manifest.
- A Principal and a student can sign in with their expected security steps. Old sessions do not work. Password and MFA owner recovery behave as intended.
- Sample student and staff photos, signatures and documents open only for permitted accounts. Pending staff stay pending; removed staff cannot sign in; staff profile revisions and joining dates match.
- Fee balances, paid/voided receipts and void audit details match.
- Historical semester marks and attendance are intact after promotions.
- Teachers/HODs remain department-scoped, students see only their own records and one Principal cannot read another Principal's private attendance.

Record the restore date, backup filename, target database and operator/result privately. Counts alone do not prove full application correctness. A live cutover is a separate owner action after the drill and a fresh pre-cutover backup; this command never changes the application's live target.

## Account recovery

- Known password: **ACCOUNT → Change password**. A fresh authenticator/recovery code is required if MFA is enabled.
- Forgotten Principal/admin password: `npm run reset:admin`. Select the approved account and enter a 12–128 character replacement twice. The password changes, sessions are revoked and an audit event is recorded; the role, email and existing MFA remain.
- Lost authenticator and all recovery codes: verify the account holder, then `npm run reset:mfa`. Confirm the exact email twice. It clears that user's MFA enrollment/recovery codes and sessions, without changing role or password. Required roles must enroll again.
- Other staff/students: an authorized Principal can issue a temporary password through account management. It expires after seven days and must be changed at sign-in. Protected current/former Principal accounts require owner recovery.

Owner commands require existing server/database access. No public self-registration or password-reset endpoint is introduced. Never share recovery codes, encryption keys or the database URI in support screenshots.

## Validation limits

Encrypted archive round-trips, wrong-key/tamper failures, no-overwrite behavior, restore-target rejection and partial-restore guards are covered by `npm run test:backup`. The API suite checks the maintenance write barrier. A real `mongodump`/`mongorestore` run, Atlas connectivity and a production recovery drill were not performed in the build workspace. Complete the drill on your infrastructure before relying on these backups.

Official references: [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/), [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/), [Atlas backups](https://www.mongodb.com/docs/atlas/backup-restore-cluster/).
