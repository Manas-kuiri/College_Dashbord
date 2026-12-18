"use client";
import type { Student } from "@/lib/types";
import {
  admissionSections,
  addressFields,
  qualificationFields,
  studentFileUrl,
  documentKinds,
  type Address,
} from "@/lib/admissions";
export function StudentDetails({ student }: { student: Student }) {
  const p = student.profile;
  const group = (title: string, entries: [string, unknown][]) => (
    <section className="admission-section" key={title}>
      <h3>{title}</h3>
      <dl className="student-details-grid">
        {entries.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{String(v || "Not provided")}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  return (
    <div className="student-registration-record">
      <div className="profile-hero">
        {p?.photoId ? (
          <img
            className="student-profile-photo"
            src={studentFileUrl(p.photoId)}
            alt={`${student.name} photograph`}
          />
        ) : (
          <span className="avatar big">{student.name[0]}</span>
        )}
        <h2>{student.name}</h2>
        <p>
          {student.roll} · {student.class_name}
        </p>
      </div>
      {group("College record", [
        ["Student Login ID", student.login_id || student.email],
        ["Student email / Gmail", student.email],
        ["Student status", student.status],
        ["Guardian", student.guardian],
        ["Guardian mobile", student.phone],
      ])}
      {p?.details ? (
        <>
          {admissionSections.map((s) =>
            group(
              s.title,
              s.fields.map((f) => [f.label, p.details[f.key]]),
            ),
          )}
          {(["presentAddress", "permanentAddress"] as const).map((key) =>
            group(
              key === "presentAddress"
                ? "Present address"
                : "Permanent address",
              addressFields.map((f) => [
                f.label,
                (key === "permanentAddress" && p.sameAddress
                  ? p.presentAddress
                  : p[key])?.[f.key as keyof Address],
              ]),
            ),
          )}
          {p.qualifications.map((q, i) =>
            group(
              `Academic qualification ${i + 1}`,
              qualificationFields.map((f) => [
                f.label,
                q[f.key as keyof typeof q],
              ]),
            ),
          )}
          <section className="admission-section">
            <h3>Admission documents</h3>
            {p.signatureId && (
              <img
                className="student-signature"
                src={studentFileUrl(p.signatureId)}
                alt="Student signature"
              />
            )}
            <ul className="student-file-list">
              {p.documentIds.map((id) => {
                const f = student.files?.find((f) => f.id === id);
                return (
                  <li key={id}>
                    <a
                      href={studentFileUrl(id, true)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {f?.filename || "Supporting document"}
                    </a>
                    <span>
                      {documentKinds[f?.kind as keyof typeof documentKinds] ||
                        "Document"}
                    </span>
                  </li>
                );
              })}
            </ul>
            {!p.documentIds.length && !p.signatureId && (
              <p>No supporting documents attached.</p>
            )}
            <p className="form-hint">
              {p.declaration
                ? "Registration details checked by the college office."
                : "Office verification not yet recorded."}
            </p>
          </section>
        </>
      ) : (
        <p className="hint-box">
          The college office can add your photograph, address and other
          registration details to this existing record.
        </p>
      )}
    </div>
  );
}
