# External integrations and operating the v4 workspace

## Razorpay online fees

Use an institution-owned merchant account. Start with test mode. This code does not create a merchant account or make the institution eligible for live payments.

1. Configure server-only `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and a separate `RAZORPAY_WEBHOOK_SECRET` in `.env`. Never use `VITE_` for secrets.
2. Set `APP_ORIGIN` to the real HTTPS portal origin. Configure the provider webhook URL as `https://YOUR-PORTAL/api/gateway-webhook` and subscribe to `payment.captured`, `payment.failed`, `refund.processed`. Configure capture behavior in the merchant account; authorized-but-not-captured payments do not create college receipts.
3. Run one managed worker with `COLLEGE_WORKER_ENABLED=1`, or schedule `npm run jobs:run` frequently. The server worker polls queued jobs every 15 seconds. Pending orders remain queued if no worker runs. A queued order is not a payment.
4. A student or Accounts creates a bounded fee order. The worker calls the provider **outside** MongoDB's retryable transactions. Once the order is Ready, the student opens the provider checkout. Refresh Online fees after checkout; the receipt appears after verified capture.
5. Webhook signatures are HMAC-SHA256 over the exact raw request bytes. Provider event IDs and payment references are deduplicated. The stored order amount and INR currency must match. A successful browser callback cannot issue a receipt.
6. If another payment already covered the fee, a verified capture is retained as **Captured - review required**. It is not silently lost or incorrectly assigned. Principal can authorize its refund. Accounts should reconcile against the provider ledger.
7. Principal can request a refund of the remaining captured amount. The worker sends it; only a confirmed refund changes the college fee balance. Signed partial refunds made through the provider are also recorded and deducted from the net paid balance. Original gross receipt amounts and refund history remain available. Fee balance and income totals use net receipts after confirmed refunds. Those reports attribute adjustments to the original receipt date; they are not a bank cash-flow statement by refund date. Manual voiding of online receipts is blocked.
8. Accounts records bank settlement reference, credit, gateway fees and other deductions against each captured order. The reconciliation form checks the arithmetic; it does not fetch a bank statement or independently prove a bank credit. Match the statement before saving. Refund bank movements must also be checked in the merchant/bank ledger.

An ambiguous external POST failure becomes **Needs reconciliation**, with no automatic POST retry. This prevents duplicate external operations after a network timeout. Check the merchant dashboard using the college order UUID as the receipt/reference. To link an existing provider order safely:

```powershell
npm run payments:reconcile -- COLLEGE_ORDER_UUID order_PROVIDER_ID
```

This owner-only CLI verifies the provider's receipt reference, amount and currency using authenticated GET requests, links the order, and reconciles captured payments. It does not create another order or resend a refund. For ambiguous refund jobs, verify the original refund in the merchant dashboard and redeliver its signed webhook. Do not manually requeue uncertain money operations.

Official references used for the adapter:

- [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/)
- [Validate and test webhooks](https://razorpay.com/docs/webhooks/validate-test/)

Live credentials, provider delivery, settlement and bank behavior have not been exercised in the development environment. Automated tests use synthetic signed payloads and no real money.

## DigiLocker / NAD

**Operations → Export published awards for institutional mapping** creates a staging CSV of published marks, credits and identity references. It is an internal college export, not an official NAD schema and not a live issuer integration. This distinction is deliberate: institutions must onboard and use the document/template identifiers assigned to them.

The institution should register through [NAD Academia](https://nad.digilocker.gov.in/academia), confirm its authorized issuer and award formats, map the staging fields into the current approved template, verify student identifiers and consent requirements with its records office, and validate a small test batch through the official institution workflow. Do not upload the internal CSV unchanged or invent university award definitions. No DigiLocker user credentials are collected by this portal.

## Scheduled backup and monitoring

The existing AES-256-GCM encrypted backup and guarded restore commands remain available. Preserve the existing encryption/authentication keys. Read `BACKUP_AND_RECOVERY.md` before restoring.

Configure `COLLEGE_BACKUP_DIR` outside the source directory and set the optional `BACKUP_MAX_AGE_HOURS` (default 36). Database Tools must be installed for real backups.

```powershell
npm run ops:backup
npm run ops:check
```

Use Windows Task Scheduler or your hosting scheduler:

- Nightly task: program `node.exe`, arguments `--import tsx backend/scripts/operations.ts backup`, **Start in** the exact project folder.
- Hourly task: the same command with `check` instead of `backup`.
- Run using the service account that can read the project environment/key files and write the backup destination. Capture scheduler output and configure host-level failed-task alerts.

Backup freshness checks and stuck payment jobs appear in Operations; the latest failed check creates a Principal action item. Database failure may prevent storing an alert, so the scheduler/server logs must also be monitored. `/api/health` supplies a minimal public health status for an external uptime monitor. An available archive does not prove a usable restore. Restore into an isolated empty database, run checks and record the actual report reference under **Record verified restore drill**. That form records evidence; it does not restore a database or verify a claim automatically.

The release does not configure cloud schedules, backup off-site replication, SMS, WhatsApp or email delivery accounts. Notifications and pending-task reminders currently appear inside the portal. Host-level scheduling and notification delivery require institution-managed services; no automatic outbound messages are sent by the included setup.

## PWA and offline privacy

The service worker registers in production builds and requires HTTPS, apart from browser localhost exceptions. It caches only its offline page, branding and the explicit `/api/public-campus` public-notice response. All private `/api/` routes, payroll, admissions and PDFs remain network-only. Public notices are published explicitly by Principal in Operations and must not contain private student/staff data. Principal can withdraw a published notice from Operations. This removes it from subsequent online responses; already cached notices can remain on a disconnected device until its next successful refresh and are labelled as potentially stale. The app does not queue offline attendance or financial writes.

## Architecture and permissions

- `backend/server/work/`: separate attendance, enrollment, exams, documents/PDF, people, timetable, campus services, import, task and payment services.
- `backend/server/routes/work.ts`: same-origin authenticated API; each operation has server-side role/scope checks.
- Authentication uses account email/ID and password only; database setup removes legacy authenticator secrets and recovery-code data.
- `lib/workspace.ts`: UI action/form definitions. These are not a security boundary; server policies remain authoritative.
- `frontend/features/work/`: shared accessible form/card workspace, bulk import and install control.
- `work_items`: typed-by-kind workflow documents, unique domain keys and optimistic versions. Writes share the existing college transaction gate. Academic history uses snapshots; old data is not fabricated.
- Existing student admission, staff approval and private attendance services remain the entry points for their original operations. Bulk import delegates to them instead of bypassing them.

Before a production rollout, validate MongoDB schema/index/transaction behavior against the real staging cluster, test provider sandbox delivery, perform a real encrypted restore, verify the institution's academic/payroll policies and test performance with realistic enrollment volumes. No production readiness certification is implied by the isolated logic/UI checks.
