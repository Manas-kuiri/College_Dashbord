import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Primitives";
import { api, niceDate } from "@/lib/utils";
import { roleLabels } from "@/lib/access";
import { addressFields } from "@/lib/admissions";
import {
  staffSections,
  staffDocumentKinds,
  staffFileUrl,
  type StaffDetail,
} from "@/lib/staff-registration";

function Details({ values }: { values: [string, string][] }) {
  return (
    <dl className="staff-detail-grid">
      {values
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}
export function StaffDetails({ detail }: { detail: StaffDetail }) {
  const p = detail.profile,
    academic = ["teacher", "hod"].includes(detail.role);
  return (
    <div className="staff-details">
      <div className="staff-identity">
        {p?.photoId && (
          <img
            src={staffFileUrl(p.photoId)}
            alt={`${detail.name} photograph`}
          />
        )}
        <div>
          <h3>{detail.name}</h3>
          <p>
            {detail.designation || roleLabels[detail.role]} ·{" "}
            {detail.departmentName}
          </p>
          <p>{detail.employeeNumber || "Existing staff account"}</p>
          <Badge>{detail.removedAt ? "Removed" : detail.status}</Badge>
        </div>
      </div>
      <Details
        values={[
          ["Login email", detail.email],
          ["Phone", detail.phone],
          ["Registered by", detail.submittedByName],
          ["Registered on", niceDate(detail.registeredAt?.slice(0, 10))],
          ["Confirmed joining date", detail.joiningDate],
          ["Review note", detail.reviewNote],
          ["Removed on", detail.removedAt?.slice(0, 10) || ""],
          ["Removal reason", detail.removalReason],
        ]}
      />
      {!p ? (
        <p className="hint-box">
          This existing account has no complete registration form on record.
        </p>
      ) : (
        <>
          {staffSections
            .filter(
              (s) =>
                (!s.academicOnly || academic) && (!s.officeOnly || !academic),
            )
            .map((section) => (
              <section className="staff-detail-section" key={section.title}>
                <h4>{section.title}</h4>
                <Details
                  values={section.fields.map((f) => [
                    f.label,
                    p.details[f.key],
                  ])}
                />
              </section>
            ))}
          {(["presentAddress", "permanentAddress"] as const).map((key) => (
            <section className="staff-detail-section" key={key}>
              <h4>
                {key === "presentAddress"
                  ? "Present address"
                  : "Permanent address"}
              </h4>
              <Details
                values={addressFields.map((f) => [
                  f.label,
                  p[key][f.key as keyof typeof p.presentAddress],
                ])}
              />
            </section>
          ))}
          <section className="staff-detail-section">
            <h4>Qualifications</h4>
            {p.qualifications.map((q, i) => (
              <p key={i}>
                <strong>
                  {q.level} · {q.subject}
                </strong>
                <br />
                {q.institution} · {q.university} · {q.year}
                {q.grade ? ` · ${q.grade}` : ""}
              </p>
            ))}
          </section>
          <section className="staff-detail-section">
            <h4>Previous employment</h4>
            {p.experience.length ? (
              p.experience.map((e, i) => (
                <p key={i}>
                  <strong>
                    {e.designation} · {e.employer}
                  </strong>
                  <br />
                  {e.from} – {e.current ? "Current" : e.to}
                  <br />
                  {e.duties}
                </p>
              ))
            ) : (
              <p>No previous employment declared.</p>
            )}
          </section>
          <section className="staff-detail-section">
            <h4>Private documents</h4>
            <ul className="student-file-list">
              {detail.files.map((file) => (
                <li key={file.id}>
                  <a
                    href={staffFileUrl(file.id, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {staffDocumentKinds[file.kind]} · {file.filename}
                  </a>
                </li>
              ))}
            </ul>
            <p className="form-hint">
              The registrar confirmed that the supplied information and
              documents were checked. Revision {detail.revision}.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
export function MyStaffRegistration() {
  const [detail, setDetail] = useState<StaffDetail | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setError("");
    api<StaffDetail>("/api/staff?id=me")
      .then((d) => {
        if (alive) setDetail(d);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [retry]);
  return (
    <section className="panel padded">
      <h2>My staff registration</h2>
      {error ? (
        <p className="error" role="alert">
          {error}{" "}
          <button className="text-button" onClick={() => setRetry(retry + 1)}>
            Retry
          </button>
        </p>
      ) : detail ? (
        <StaffDetails detail={detail} />
      ) : (
        <p role="status">Loading your registration…</p>
      )}
      <p className="form-hint">
        Contact the college office for corrections. Changes to approved
        registration details require the Principal.
      </p>
    </section>
  );
}
