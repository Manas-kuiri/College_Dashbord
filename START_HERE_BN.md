# Raghunathpur College — সংস্করণ 4.0.0 চালানোর নিয়ম

এটি React + Node/Express + MongoDB Atlas project। তোমার **Node.js 24.14.0** চলবে। ZIP extract করে যে **raghunathpur-college** folder-এর মধ্যে **package.json** আছে, সেটি VS Code-এ খোলো। পুরোনো project-এর ওপর ফাইল মিশিয়ে দেবে না।

নতুন feature-গুলো ধাপে ধাপে চালু করার নির্দেশনা: [UPGRADE_4_0_BN.md](UPGRADE_4_0_BN.md)। Online fees, worker, backup scheduler ও institutional export-এর জন্য দেখো [INTEGRATIONS_4_0.md](INTEGRATIONS_4_0.md)।

## আগের Atlas project আপডেট করো

1. পুরোনো server-এ `Ctrl+C` দাও। আগে Atlas/database-এর একটি যাচাই করা backup রাখো।
2. নতুন ZIP আলাদা folder-এ extract করো। পুরোনো `.env` নতুন `package.json`-এর পাশে copy করো। **একই Atlas database name রাখবে।**
3. আগে 3.4 বা পরের সংস্করণ ব্যবহার করলে `.college-auth-key` ও `.college-backup-key`-ও আগের জায়গা থেকে copy করো। Private environment variable দিয়ে key দেওয়া থাকলে সেই একই value রাখবে। **পুরোনো encrypted data-এর জন্য নতুন key বানাবে না।**
4. নতুন folder-এর terminal-এ চালাও:

```powershell
npm install
npm run db:setup
npm run dev
```

তারপর **http://localhost:5173** খোলো। `.env`-এ অন্য port/origin থাকলে terminal-এ দেখানো URL ব্যবহার করো। **আগের college-এর জন্য `setup:principal` আবার চালাবে না।**

এই update-এ `db:setup` প্রয়োজন: নতুন workflow collection/index, বর্তমান enrollment snapshot, staff profile/document collections এবং missing office choices তৈরি করবে। পুরোনো college records বা password মুছবে না; security setup-এর প্রথমবার পুরোনো sessions বন্ধ হবে। সবাই আগের email/ID ও password দিয়ে ঢুকে **নতুন ১২–১২৮ অক্ষরের password** বেছে নেবে। এরপর Principal, Super Administrator ও Accountant authenticator সেটআপ করবে। Setup আবার চালালে ইতিমধ্যে বদলানো password আবার বদলাতে হবে না।

3.3 বা তার আগের সংস্করণ থেকে প্রথম upgrade-এ setup দুটি private key file তৈরি করবে। এগুলো আলাদা নিরাপদ জায়গায় রেখে দাও। File ও password কারও সঙ্গে chat/email-এ share করার দরকার নেই।

## নতুন teacher/staff registration

1. **Principal বা College Office login → ACCESS & PEOPLE → Staff registration → Register staff** খোলো।
2. নাম, email, mobile, post/role, department/office, photo, জন্মতারিখ, ঠিকানা, emergency contact, qualification, experience ও appointment/joining details পূরণ করো। Bank/PAN/medical details optional; প্রয়োজন থাকলেই দেবে।
3. Temporary password দাও বা **Generate password** ব্যবহার করো। Submit করার আগে password নিরাপদে রাখো; saved form থেকে password আবার দেখা যাবে না। Declaration দিয়ে submit করো। **Principal নিজে form জমা দিলেও status pending থাকবে।**
4. Principal **Accounts & approvals → Review** থেকে সম্পূর্ণ form/document দেখবেন, department ও teaching assignments দেবেন, actual joining date ও verification নিশ্চিত করে approve করবেন। তার আগে login হবে না। Approval-এর পর temporary password ৭ দিন valid; প্রথম login-এ বদলাতে হবে।
5. Office pending/rejected form **Correct & resubmit** করতে পারবে। Approved form শুধু Principal সংশোধন করতে পারবেন; resubmit করলে account আবার pending হবে এবং পুরোনো session বন্ধ হবে।
6. **শুধু Principal → Remove account** দিয়ে reason ও exact email নিশ্চিত করে staff access বন্ধ করতে পারবেন। Office পারবে না। পুরোনো photo/documents, attendance, payroll ও audit history সংরক্ষিত থাকবে। Removed account review/reset দিয়ে ফের চালু করা যাবে না।

Staff নিজের **My profile**-এ নিজের form দেখতে পারবে; অন্য staff/student-এর কাছে private HR information যাবে না। Public sign-up বন্ধই থাকবে। Student admission-এর জন্য Principal approval এখনও লাগবে না। পুরোনো staff account-এর তথ্য বানিয়ে পূরণ করা হবে না; সেগুলো আগের মতো চলবে। Payroll roster-এ নাম লেখার সঙ্গে portal login তৈরি এক নয়।

বিস্তারিত: [STAFF_REGISTRATION.md](STAFF_REGISTRATION.md)।

## আগের security update-ও রয়েছে

- অন্য administrator Principal-এর password reset বা role বদলে তাঁর private attendance দেখতে পারবে না। আগে Principal ছিলেন এবং private attendance আছে—এমন account-ও protected থাকবে।
- Marks দেওয়া হয়ে গেলে exam-এর semester, subject বা maximum marks বদলে ভুল percentage তৈরি করা যাবে না। Marks update-এর audit থাকবে।
- একই payment request retry করলে নতুন receipt/দ্বিতীয় ledger entry হবে না। UPI, bank transfer ও card-এর জন্য unique transaction reference লাগবে।
- Payment void করলে কে, কখন ও কেন করেছেন—তা receipt/report এবং audit-এ থাকবে।
- Student semester বদলালেও পুরোনো attendance ও result আগের semester-এই থাকবে। পুরোনো record-এ semester না থাকলে তা স্পষ্টভাবে দেখাবে।
- নতুন student-এর জন্য **১৬ অক্ষরের random temporary password** হবে; প্রথম অক্ষর capital। Name/DOB দিয়ে password বানানো হবে না। Password ৭ দিন পরে expire করবে এবং প্রথম login-এ বদলাতেই হবে।
- Authenticator, একবার ব্যবহারযোগ্য recovery code এবং encrypted backup/restore command যোগ হয়েছে।

## নতুন installation হলে

### ১. Atlas প্রস্তুত করো

- [MongoDB Atlas](https://cloud.mongodb.com/)-এ cluster তৈরি করো।
- Database user তৈরি করো; এটি Atlas website-এর login নয়। Setup-এর জন্য ওই database-এর collections/indexes/validators তৈরি করার permission দরকার। পরে portal চালাতে সীমিত read/write user রাখা যায়।
- Network Access / IP Access List-এ তোমার computer বা server-এর public IP দাও।
- Cluster-এর **Connect → Drivers → Node.js** থেকে connection string copy করো।

### ২. Project configure করো

`package.json` থাকা folder-এর terminal-এ:

```powershell
npm install
Copy-Item .env.example .env
```

**শুধু নতুন installation-এ** `.env.example` copy করবে; existing `.env` overwrite করবে না। VS Code-এ `.env` edit করো:

```dotenv
MONGODB_URI=mongodb+srv://YOUR_DB_USER:YOUR_URL_ENCODED_PASSWORD@YOUR_CLUSTER.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=raghunathpur_college
PORT=5173
APP_ORIGIN=http://localhost:5173
TRUST_PROXY=0
REQUIRE_MFA_ROLES=principal,admin,accountant
```

`YOUR_...`-এর জায়গায় আসল Atlas তথ্য বসাও। Password-এ `@`, `#`, `%`, `/` ইত্যাদি থাকলে URI-এর password অংশ percent-encode করবে। Database URI React code-এ রাখবে না।

### ৩. Database ও প্রথম Principal account তৈরি করো

```powershell
npm run db:setup
npm run setup:principal
npm run dev
```

Terminal-এ Principal-এর নাম, email এবং ১২–১২৮ অক্ষরের password দেবে। Password লেখার সময় দেখা না যাওয়াই স্বাভাবিক। Browser-এ **Principal** role বেছে নিজের email/password দিয়ে ঢোকো এবং authenticator সেটআপ করো। কোনো default password বা public signup নেই।

**পুরোনো D1/SQLite data থাকলে:** আগে README-এর **Existing version 2.4 data** অনুসরণ করো। Import-এর আগে destination database খালি থাকা দরকার। Import সফল হলে `npm run db:setup` করবে, তারপর portal চালাবে।

## Authenticator ব্যবহার

Principal, legacy Super Administrator ও Accountant-এর জন্য এটি বাধ্যতামূলক। অন্য role চাইলে **ACCOUNT → Change password** পেজ থেকে চালু করতে পারে।

1. Portal-এর security screen-এ নিজের current password দাও।
2. নিজের authenticator app-এ **Enter setup key / Manual entry** বেছে portal-এ দেখানো key বসাও। Account type হবে **Time based**।
3. App-এর বর্তমান ছয় সংখ্যার code portal-এ দাও। Setup key ১০ মিনিট পরে expire করে।
4. আটটি recovery code download/সংরক্ষণ করো। **I have saved my recovery codes securely** নির্বাচন করে Continue চাপো।
5. পরের login-এ password-এর সঙ্গে বর্তমান authenticator code দেবে। Phone না থাকলে একটি অব্যবহৃত recovery code ব্যবহার করা যাবে; একটি code একবারই কাজ করবে।

একই authenticator code দ্বিতীয়বার গ্রহণ হবে না। Login-এর পরপর password বদলালে পরের code আসা পর্যন্ত অপেক্ষা করো। Phone/server-এর ঘড়ি সঠিক রাখো।

## Password বা authenticator হারালে

Password মনে থাকলে **ACCOUNT → Change password**। Authenticator চালু থাকলে একটি নতুন code-ও লাগবে।

Principal/Super Administrator-এর password বা login email ভুলে গেলে server owner নিজের terminal-এ চালাবে:

```powershell
npm run reset:admin
```

Account বেছে নতুন ১২–১২৮ অক্ষরের password দুবার দেবে। Login email, role ও college data বদলাবে না; পুরোনো sessions বন্ধ হবে। **Authenticator চালু থাকলে সেটি থাকবে।**

Authenticator এবং সব recovery code হারালে server owner account holder-এর পরিচয় যাচাই করে চালাবে:

```powershell
npm run reset:mfa
```

এতে নির্বাচিত account-এর authenticator reset ও sessions বন্ধ হবে। Password বদলাবে না। Required role পরের login-এ আবার authenticator সেটআপ করবে। Reset command-এর জন্য Atlas connection কাজ করতে হবে।

## কলেজের দৈনন্দিন কাজ

- **Principal:** staff account তৈরি, approve ও department/batch/subject assign করবে। অন্য Principal account portal থেকে তৈরি করা যাবে না।
- **College Office:** staff registration submit/correction এবং photo, address, guardian, qualification ও প্রয়োজনীয় enrolment তথ্য দিয়ে student ভর্তি করবে। Email/Gmail হবে student-এর portal ID; save-এর পরে login slip একবার পাওয়া যাবে। এটি Gmail account-এর password নয়।
- **Student:** Principal approval ছাড়াই নিজের temporary password দিয়ে ঢুকে personal password বেছে নেবে। শুধু নিজের data এবং admitted department/semester-এর academic তথ্য দেখবে।
- **Teacher/HOD:** assigned scope-এর attendance, progress, presentations ও academic কাজ update করবে। HOD অন্য department-এর data বদলাতে পারবে না।
- **Calendar/events:** সব login-এর calendar থাকবে। Principal college/department holiday publish করবে; HOD নিজের department-এর holiday। Office non-holiday event/function প্রকাশ করতে পারবে।
- **Leaving:** Student application দেবে বা Office লিখিত application record করবে। Office verify করার পরে Principal removal নিশ্চিত করবে। Portal বন্ধ হবে, পুরোনো records থাকবে।

### Staff ও Principal attendance

Teacher, HOD, Office, Accountant, Librarian ও Exam Officer **CAMPUS HOME → My attendance** থেকে প্রতিদিন check-in/check-out করবে। সময় server থেকে IST অনুযায়ী হবে। মাসভিত্তিক নিজের history/download থাকবে। অন্যের হয়ে বা backdate করে attendance দেওয়া যাবে না।

Principal **Staff attendance report** থেকে staff-এর date/department/name/status filter ও CSV পাবে। Principal-এর নিজের attendance শুধু তাঁর account-এই দেখা যাবে; অন্য Principal/Super Administrator বা student দেখতে পারবে না। পরে role বদলালেও private records private থাকবে। Database/server owner-এর underlying storage access এই portal privacy-এর বাইরে।

**Not marked মানে absent নয়।** একই দিনের রাত ১২টা IST-এর আগে check-out করতে হবে। এটি self-reported attendance; GPS বা biometric উপস্থিতি যাচাই করে না।

### Student progress ও calendar

Teacher/HOD **Mark attendance** এবং **Daily progress → Add progress** ব্যবহার করবে। Student নিজের attendance, classwork, homework, presentation, practical, completion, feedback ও next steps দেখবে। একটি student-এর দিনে একটি attendance; এটি subject-wise register নয়।

Calendar-এ real month grid, date selection, Today ও holiday/event filters আছে। Weekend দেখালেই official holiday নয়; অনুমোদিত ছুটি publish করতে হবে। Student college-wide ও নিজের department-এর event দেখবে, staff-only event নয়।

## Backup ও restore

বিস্তারিত: [BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)। আগে server computer-এ **MongoDB Database Tools** install করে `mongodump` ও `mongorestore` PATH-এ রাখো। তারপর:

```powershell
npm run db:backup -- "D:\CollegeBackups"
```

তৈরি হওয়া `.rcbackup` file encrypted। `.college-backup-key` ছাড়া এটি restore হবে না। MFA চালানোর জন্য `.college-auth-key`-ও প্রয়োজন। Key files backup archive-এর বাইরে আলাদাভাবে সুরক্ষিত রাখবে।

Test restore-এর উদাহরণ—নিজের আসল backup filename দেবে:

```powershell
npm run db:restore -- "D:\CollegeBackups\YOUR-BACKUP.rcbackup" raghunathpur_restore_test
```

Target নতুন ও খালি database হতে হবে। Live/source database overwrite হবে না। Command `.env` বদলাবে না। আলাদা test instance-এ login, documents, fees, reports এবং private attendance যাচাই করার পরে তবেই deployment switch করবে। Task Scheduler setup ও restore checklist backup guide-এ আছে; schedule নিজে থেকে চালু করা হয়নি।

## পরীক্ষা, build ও সাধারণ সমস্যা

```powershell
npm run typecheck
npm run test:ui
npm run test:logic
npm run test:backup
npm test
npm run build
npm start
```

এই সংস্করণে **৩৩৬টি API logic, ১৬৯টি React UI এবং ৭টি backup safety check** পাস করেছে; TypeScript ও build-ও পাস করেছে। এখানে আসল MongoDB process `Operation not permitted` দিয়ে বন্ধ হয়েছে। **তোমার Atlas connection, real transaction/index, পূর্ণ backup/restore এবং production load যাচাই করা হয়নি।** আলাদা test database-এ যাচাই করে live rollout করো।

| সমস্যা                                | কী করবে                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------ |
| `ENOENT ... package.json`             | Inner project folder-এ ঢুকবে; `Get-ChildItem package.json` দিয়ে দেখবে।                     |
| `querySrv ECONNREFUSED` / `ENOTFOUND` | Atlas থেকে hostname নতুন করে copy করো; DNS/network/firewall এবং Atlas IP access যাচাই করো। |
| শুধু `Restarting server/index.ts`     | `Ctrl+C` দিয়ে `node --import tsx server/index.ts` চালাও; নিচের আসল startup error দেখো।     |
| Security setup required               | একই `.env` ও আগের key files রেখে `npm run db:setup` চালাও।                                 |
| Temporary password expired            | Principal-এর মাধ্যমে authorized password reset করাও।                                       |
| Authenticator key unavailable         | আগের `.college-auth-key`/private key ফিরিয়ে দাও; existing MFA থাকলে নতুন key বানাবে না।    |
| Backup tool পাওয়া যাচ্ছে না           | MongoDB Database Tools install/PATH ঠিক করো অথবা `.env`-এ executable path দাও।             |

Atlas শুধু database রাখে; website-এর জন্য Node.js hosting লাগবে। Production-এ HTTPS, private environment variables, persistent key storage এবং আলাদা backup location ব্যবহার করো। Folder structure, permissions ও migration-এর বিস্তারিত README-তে আছে।
