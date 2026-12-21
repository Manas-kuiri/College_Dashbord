"use client";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { StudentCredentials } from "@/lib/types";

export function StudentLoginSlip({
  credentials,
  onDone,
}: {
  credentials?: StudentCredentials;
  onDone: () => void;
}) {
  const [show, setShow] = useState(false);
  function download() {
    if (!credentials) return;
    const text = [
      "Raghunathpur College · Student portal login",
      `Student: ${credentials.studentName}`,
      `Admission number: ${credentials.admissionNumber}`,
      `Portal: ${window.location.origin}`,
      "Account role: Student",
      `Student Login ID (email): ${credentials.loginId}`,
      `Initial password: ${credentials.password}`,
      "Status: Active — ready to sign in",
      "Keep this slip private. The temporary password expires in 7 days. You must choose a new password at first sign-in.",
      "Use the college-issued password to access the student portal.",
      "Student access is restricted to your own records and student services.",
    ].join("\n");
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    const filename =
      credentials.admissionNumber.replace(/[^a-zA-Z0-9_-]/g, "_") || "student";
    link.download = `${filename}-login.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section
      className="student-registration"
      aria-label="Student login credentials"
    >
      <div className="success-note" role="status">
        <Icon name="ShieldCheck" size={20} /> Student registration saved
      </div>
      {credentials ? (
        <>
          <h2>Student portal login slip</h2>
          <p>
            Save these credentials before closing. The initial password is shown
            only here and cannot be retrieved later.
          </p>
          <dl className="student-details-grid">
            <div>
              <dt>Student</dt>
              <dd>{credentials.studentName}</dd>
            </div>
            <div>
              <dt>Admission number</dt>
              <dd>{credentials.admissionNumber}</dd>
            </div>
            <div>
              <dt>Student Login ID (email)</dt>
              <dd className="login-credential">{credentials.loginId}</dd>
            </div>
            <div>
              <dt>Initial password</dt>
              <dd className="login-credential">
                {show ? credentials.password : "••••••••"}{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setShow(!show)}
                >
                  {show ? "Hide password" : "Show password"}
                </button>
              </dd>
            </div>
            <div>
              <dt>Account role</dt>
              <dd>Student</dd>
            </div>
            <div>
              <dt>Login status</dt>
              <dd>Active — ready to sign in</dd>
            </div>
          </dl>
          <p className="hint-box">
            Share the slip privately with this student. Select Student on the
            login page and use this email and college-issued password. The
            temporary password expires in 7 days. You must choose a new password
            at first sign-in. The account can access only its own records and
            student services.
          </p>
          <div className="row-actions">
            <button type="button" className="btn primary" onClick={download}>
              <Icon name="Download" size={18} /> Download login slip
            </button>
            <button type="button" className="btn secondary" onClick={onDone}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Registration has been saved. The login slip could not be displayed.
            Ask the Principal to reset the student's password from Accounts &
            approvals; do not submit this admission again.
          </p>
          <button type="button" className="btn primary" onClick={onDone}>
            Done
          </button>
        </>
      )}
    </section>
  );
}
