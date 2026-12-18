# Teacher and staff registration

Open **ACCESS & PEOPLE → Staff registration** from a **Principal** or **College Office (clerk)** login. Public sign-up remains disabled. Students continue through the separate Office admission form and do not need Principal approval.

## Permissions

| Action                                                              | College Office | Principal                  | Other staff      | Student |
| ------------------------------------------------------------------- | -------------- | -------------------------- | ---------------- | ------- |
| Register teacher, HOD, clerk, accountant, librarian or exam officer | Yes            | Yes                        | No               | No      |
| Read complete staff registration and private documents              | Ordinary staff | Ordinary staff             | Own profile only | No      |
| Correct and resubmit a pending/rejected registration                | Yes            | Yes                        | No               | No      |
| Correct an approved registration                                    | No             | Yes; returns it to pending | No               | No      |
| Approve/reject joining or change staff access                       | No             | Yes                        | No               | No      |
| Remove a staff account                                              | No             | Yes                        | No               | No      |

Current, legacy and protected former Principal accounts cannot be created, reassigned or removed through this staff workflow. Server-owner provisioning/recovery stays separate. A legacy Super Administrator does not gain the new staff registration, review or removal permissions.

## 1. Complete the form

Select **Register staff** and enter:

- Full name, email login, mobile number, account role and an active department/office. Teachers/HODs require an Academic department. Designation is recorded separately from the access role.
- Date of birth, nationality, personal/contact information and an emergency contact with relationship and phone.
- Present address and permanent address, or select “Same as present address”.
- At least one completed qualification: qualification, institution, awarding body, subject and passing year. Up to eight qualifications are supported.
- Appointment type, designation, proposed joining date, appointment references and reporting/work location. Teaching roles include specialization and research information; office roles include administrative/software skills.
- Up to ten previous employment entries, including dates, designation and responsibilities.
- A required photograph; optional signature and up to ten supporting documents. Photos/signatures accept JPEG, PNG or WebP up to 2 MB. Supporting files also accept PDF, up to 5 MB each. Contents and ownership are checked by the API.
- Optional payroll details, bank/PAN references, accessibility information and remarks. These sensitive details are not mandatory for registration and are not included in the staff list or general audit payloads.
- A 12–128 character temporary password and confirmation, or use **Generate password** for 16 random characters. Record it securely before submitting; the saved form does not reveal it later. Confirm the registrar's declaration.

The saved record receives an `RC-EMP-…` reference and **pending** status, including when the Principal submits it. It does not yet allow login. A successful save closes the credential form; a failed save keeps the draft. Unattached uploads can be reused or discarded by their uploader. No draft/password is written to browser local storage.

## 2. Principal review and joining

Open **Accounts & approvals**, choose **Review**, and read the complete registration and attached documents. Set the role, department and access. Assign batches and subjects for a teacher; HOD scope follows that department. Confirm the **actual joining date**, no later than today, and check the verification declaration before approving.

Approval requires the current form revision. If Office changes the form while it is being reviewed, approval is rejected until the latest version is opened. Reject or suspend with a reason when appropriate. Office can correct and resubmit rejected forms; it cannot approve them.

The temporary password's seven-day validity starts on approval. Share credentials privately with the verified staff member. First login requires a personal password change; roles subject to the existing MFA policy must also enroll an authenticator. No email is sent automatically.

## 3. Corrections and personal view

Use **Correct & resubmit** from the staff register. Enter a new temporary password and reconfirm the details. Every resubmission increments the revision, clears access assignments, ends active sessions and returns the record to pending. Only the Principal can do this for an approved account. Ordinary teaching-assignment changes can instead be made through Principal account review.

Approved staff can read their own saved registration under **My profile**. HOD/Teacher accounts cannot read another staff member's HR or bank information. Students cannot read staff profiles, files or staff attendance. Office/Principal may read ordinary staff registrations for administration; underlying database owners still control storage.

## 4. Principal-only removal

In **Staff registration**, choose **Remove account**, enter a reason and type the exact staff email. Confirmation immediately suspends access and revokes every active session. Office has no removal control, and direct API attempts are also rejected.

Removal archives the account instead of physically erasing employment records. Registration, documents, attendance, payroll links and audit history remain. Removed accounts cannot be reactivated through review, password reset or resubmission. Their email remains reserved to prevent a second account silently replacing the old employment identity. Rejoining or legal retention/erasure procedures need a separately agreed owner workflow; this release does not automate them.

## Existing installations and data

Run `npm run db:setup` before starting v3.5. It creates staff-profile/file collections and indexes and adds missing College Administration, Accounts Office and Examination Office choices. The Central Library and academic catalogue remain available. Repeating setup preserves existing departments, including inactive offices.

Existing accounts continue working with their existing permissions; profiles are not fabricated for them. The staff register labels an older account without a complete form. Those accounts retain the existing Principal access-review flow and can be removed by the Principal if they are ordinary staff. This release's complete registration form applies to new accounts and corrections of registrations created through this form.

The legacy **Staff/payroll** module is a financial roster; its rows do not create portal logins. New registration records optional payroll details but does not automatically create a salary ledger or alter historical salary entries.

Private staff data lives in `staff_profiles`, `staff_files` and `staff_file_data`. Include all three in backups; the supplied encrypted backup command includes them automatically. `STAFF_REGISTRATION.md`, `README.md` and `START_HERE_BN.md` describe application behavior; no live college account is created, approved or removed by installing the ZIP.
