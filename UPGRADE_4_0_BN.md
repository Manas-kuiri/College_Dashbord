# Raghunathpur College — v4.0 upgrade

এই release-এ কলেজের কাজগুলো আলাদা workspace-এ যোগ করা হয়েছে। আগের admission, account approval, department access, staff attendance, calendar ও security ব্যবস্থা থাকছে। নতুন student ভর্তি করার পরে Principal approval লাগে না। Staff registration-এর approval আগের মতো Principal দেবেন।

## আগে থেকে project চালু থাকলে

1. পুরোনো server বন্ধ করো: terminal-এ `Ctrl+C`।
2. আগের database-এর encrypted backup নাও। `.env`, `.college-auth-key` ও `.college-backup-key` আলাদা নিরাপদ জায়গায় রাখো। পুরোনো key বদলাবে না।
3. নতুন ZIP extract করে ভিতরের `raghunathpur-college` folder খোলো—এই folder-এই `package.json` থাকতে হবে। পুরোনো `node_modules` বা `dist` copy করবে না।
4. আগের `.env` ও key files নতুন folder-এ রাখো। আগের `MONGODB_URI` এবং `MONGODB_DB` ব্যবহার করবে। নিজের আসল credentials কাউকে পাঠাবে না।
5. এই folder-এর terminal-এ চালাও:

```powershell
Get-ChildItem package.json
npm install
npm run db:setup
npm run dev
```

6. Terminal-এর URL খোলো; সাধারণত `http://localhost:5173`। পুরোনো login ব্যবহার করো। Existing college-এর জন্য আবার `setup:principal` চালাবে না।

`db:setup` নতুন collection/index তৈরি করে এবং বর্তমান student batch-এর একটি enrollment snapshot রাখে। আগের semester-এর অজানা ইতিহাস তৈরি করে না। একই setup আবার চালালে নতুন করে student/account তৈরি হবে না। Database data ZIP-এর মধ্যে নেই; Atlas-এ তোমার আগের data থাকবে।

## কোন ধাপে কী চালু করবে

| ধাপ | কাজ                                               | প্রথমে যা সেট করতে হবে                                                   |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------ |
| ১   | My tasks, notifications ও Class-period attendance | শিক্ষক/HOD-এর সঠিক department, batch ও subject assignment                |
| ২   | Bulk registration                                 | CSV template, পূর্ণ student/staff details, প্রত্যেকের আলাদা photo        |
| ৩   | Semester registration ও examination               | পরের batch, course/credit/elective, অনুমোদিত grading ও attendance policy |
| ৪   | Certificate ও student ID                          | Office verification; Principal-এর wording/validity approval              |
| ৫   | Staff leave ও payroll                             | Working weekdays, holidays, annual allowance; Accounts salary draft      |
| ৬   | Timetable changes, library barcode ও equipment    | মূল timetable, catalogue quantity, physical barcode/unit code            |
| ৭   | Scholarship/placement/grievance tracking          | Student services-এর আবেদন, required-document checklist, case handler     |
| ৮   | Online fees                                       | College-এর gateway account, test credentials, HTTPS webhook এবং worker   |
| ৯   | PWA, public offline notice ও backup monitoring    | Production HTTPS, OS scheduler, backup destination, restore drill        |

## ব্যবহার করার নিয়ম

- **Class-period attendance:** Teacher/HOD নতুন class register খুলবে → প্রত্যেক student-এর status দেবে → publish করবে। Student শুধু নিজের marks ও percentage পাবে। Published entry সরাসরি বদলানো যায় না; correction request-এর review লাগে। Legacy daily attendance এবং নতুন period attendance আলাদা report—দুটো মিশিয়ে শতাংশ দেখানো হয় না।
- **Semester:** Office/student next semester registration জমা দেয়। Core/practical course স্বয়ংক্রিয়ভাবে অন্তর্ভুক্ত হয়; electives বেছে নেওয়া যায়। Principal review করলে বর্তমান batch বদলায়, আগের enrollment ও result থাকে। Backlog তালিকা published failed result থেকে তৈরি হয়; university promotion rules নিজে থেকে ধরে নেওয়া হয় না।
- **Examination:** Principal approved policy তৈরি করবে → Exam Office exam তৈরি করবে → আবেদন → eligibility/seat approval → teacher marks → অন্য reviewer verification → Principal publication। `Grade:minimum percentage:points` আকারে কলেজের অনুমোদিত grading table দিতে হবে। এখানে SKBU-এর কোনো অনুমান করা grading rule বসানো নেই।
- **Documents:** Student/Office request → Office verify → Principal issue। Certificate PDF-এ QR থাকে। Student ID-এর জন্য PNG/JPEG photo লাগবে; দুই পৃষ্ঠার wallet-size PDF print করা যায়। QR verification অন্য কারও student record প্রকাশ করে না। Certificate wording কলেজের authorized person যাচাই করবেন।
- **Bulk import:** একবারে সর্বোচ্চ ২০টি row। CSV/Excel preview error দেখাবে; reviewed rows-ই commit হবে। Office student ভর্তি করতে পারবে; Office/Principal staff submit করতে পারবে। Generated temporary login slips একবারই দেখা যায়—প্রত্যেককে শুধু তার নিজের details দেবে। Staff approval না হওয়া পর্যন্ত login চালু হবে না।
- **Leave:** Principal working-week ও annual balance সেট করবেন। Saved holidays এবং সংশ্লিষ্ট department/college-এর published staff holidays বাদ পড়বে। Teacher leave HOD/Principal review করতে পারবেন; অন্য staff-এর ক্ষেত্রে Principal। কেউ নিজের leave approve করতে পারবেন না।
- **Payroll:** Accounts salary draft করবে; Principal review করবে। Employee শুধু নিজের approved payslip download করতে পারবে। এটি bank transfer, tax filing বা statutory payroll calculation করে না—approved amounts ও calculation note দিতে হবে।
- **Student support:** মূল আবেদন `Student services`-এ। নতুন workspace-এ document link, checklist, interview, handler ও resolution due date থাকে। Approval/fulfilment মূল service request-এর authorized review-এর মাধ্যমে হয়। Grievance-এর details applicant ও authorized leadership-এর মধ্যে সীমিত।
- **Language:** নতুন workspace-এর navigation, প্রধান actions ও form labels বাংলা/English করা হয়েছে। Legacy screen, technical explanations এবং কলেজে লেখা content মূল ভাষাতেই থাকে।
- **PWA:** Production build-এ supported browser-এর install option আসবে। Offline অবস্থায় personal data, HR documents বা login credentials cache করা হয় না। Principal ইচ্ছা করে প্রকাশ করলে শুধু public notice offline-এ পাওয়া যায়।

## Online fees চালুর আগে

`.env.example`-এর gateway settings দেখে নিজের `.env`-এ test keys বসাও। [INTEGRATIONS_4_0.md](INTEGRATIONS_4_0.md)-এ webhook, refund ও reconciliation-এর নির্দেশনা আছে। Localhost-এ public webhook পৌঁছায় না; test-এর জন্য নিজের HTTPS environment দরকার। Browser-এর success message দেখে receipt তৈরি হয় না—verified provider confirmation লাগবে।

## পরীক্ষা ও production build

```powershell
npm run typecheck
npm run test:logic
npm run test:workspace
npm run test:ui
npm run test:workspace:ui
npm run test:backup
npm run build
npm start
```

`test:logic` ও `test:workspace` isolated database test double ব্যবহার করে; তোমার Atlas account-এ connect করে না। Real MongoDB engine test-এর command `npm test`; সেটি local replica-set binary চালাতে পারার environment চায়।

Live Atlas transactions/indexes, gateway settlement, real backup restore, production load এবং institution-specific university rules deployment-এর নিজের staging environment-এ যাচাই করতে হবে। DigiLocker/NAD-এর জন্য এই release published-result staging export দেয়; approved institutional onboarding ও template mapping ছাড়া সরাসরি NAD publish করে না।
