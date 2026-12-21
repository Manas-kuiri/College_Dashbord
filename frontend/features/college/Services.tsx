"use client";
import { useState } from "react";
import type { SchoolData, User } from "@/lib/types";
import type { CollegeRequest } from "@/lib/college-types";
import { requestTypes, collegeName } from "@/lib/college";
import { roleLabels } from "@/lib/access";
import { today } from "@/lib/utils";
import { Badge, Empty, FieldInput, Modal } from "@/components/ui/Primitives";
import { useCollegeData } from "./useCollegeData";
export function Services({
  user,
  school,
  onSchoolChange,
}: {
  user: User;
  school: SchoolData;
  onSchoolChange?: () => Promise<void>;
}) {
  const { data, error, busy, notice, mutate, reload, setError } =
    useCollegeData();
  const [mode, setMode] = useState(
      ["admin", "principal", "hod", "clerk"].includes(user.role)
        ? "review"
        : "mine",
    ),
    [form, setForm] = useState<any>(null),
    [detail, setDetail] = useState<CollegeRequest | null>(null),
    [decision, setDecision] = useState(""),
    [response, setResponse] = useState(""),
    [confirmRemoval, setConfirmRemoval] = useState(false),
    [typeFilter, setTypeFilter] = useState("");
  const rows = (data?.requests || []).filter(
    (r) =>
      (mode === "mine" ? r.owner_id === user.id : r.owner_id !== user.id) &&
      (!typeFilter || r.type === typeFilter),
  );
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (
      await mutate({
        ...form,
        action: form.officeEntry ? "office-leaving-request" : "request",
      })
    )
      setForm(null);
  }
  async function review(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    if (
      await mutate({
        action: "review-request",
        id: detail.id,
        currentStatus: detail.status,
        status: decision,
        response,
        confirmRemoval,
      })
    ) {
      setDetail(null);
      if (detail.type === "College leaving" && decision === "Fulfilled") {
        try {
          await onSchoolChange?.();
        } catch {
          setError(
            "Student removed. Refresh the student register to see the updated archive.",
          );
        }
      }
    }
  }
  return (
    <>
      <div className="page-intro">
        <p>
          Apply for leave, certificates, scholarships and placements, or submit
          a grievance or college leaving application. Track each decision here.
        </p>
        <button
          className="btn primary"
          onClick={() =>
            setForm({
              type: "Leave",
              title: "",
              details: "",
              fromDate: today(),
              toDate: today(),
              referenceId: "",
            })
          }
        >
          New application
        </button>
        {user.role === "clerk" && (
          <button
            className="btn secondary"
            onClick={() =>
              setForm({
                officeEntry: true,
                type: "College leaving",
                studentId: "",
                details: "",
                referenceId: "",
                fromDate: today(),
                confirmReceived: false,
              })
            }
          >
            Record leaving application
          </button>
        )}
      </div>
      {!form && !detail && error && (
        <div className="error" role="alert">
          {error}
          <button className="text-button" onClick={reload}>
            Retry
          </button>
        </div>
      )}
      {!form && !detail && notice && (
        <p className="success-note" role="status">
          {notice}
        </p>
      )}
      <section className="panel">
        <div className="table-toolbar">
          <label className="field">
            <span>Application type</span>
            <select
              aria-label="Filter applications by type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="">All types</option>
              {requestTypes.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
          <div className="role-switch">
            <button
              className={mode === "mine" ? "selected" : ""}
              onClick={() => setMode("mine")}
            >
              My applications
            </button>
            {["admin", "principal", "hod", "clerk"].includes(user.role) && (
              <button
                className={mode === "review" ? "selected" : ""}
                onClick={() => setMode("review")}
              >
                Review desk
              </button>
            )}
          </div>
          <button className="btn secondary" onClick={reload}>
            Refresh
          </button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Application",
                  "Applicant",
                  "Type",
                  "Submitted",
                  "Status",
                  "Action",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.title}</strong>
                    <small>{r.id.slice(0, 8)}</small>
                  </td>
                  <td>
                    {r.owner_name}
                    <small>{roleLabels[r.owner_role as User["role"]]}</small>
                  </td>
                  <td>{r.type}</td>
                  <td>{r.created_at.slice(0, 10)}</td>
                  <td>
                    <Badge>{r.status}</Badge>
                  </td>
                  <td>
                    <button
                      className="btn tiny"
                      onClick={() => {
                        setDetail(r);
                        setDecision(r.reviewActions[0] || "");
                        setConfirmRemoval(false);
                        setResponse("");
                      }}
                    >
                      {r.reviewActions.length ? "Review" : "View"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty
            title={data ? "No applications here" : "Loading applications…"}
            text={
              mode === "mine"
                ? "Your submitted applications and responses will appear here."
                : "Applications within your review permissions appear here."
            }
          />
        )}
      </section>
      {form && (
        <Modal
          title={
            form.officeEntry
              ? "Record received leaving application"
              : "New application"
          }
          onClose={() => !busy && setForm(null)}
        >
          <form onSubmit={save}>
            <div className="form-grid">
              {form.officeEntry ? (
                <>
                  <FieldInput
                    field={{
                      key: "leavingStudent",
                      label: "Student",
                      type: "select",
                    }}
                    value={form.studentId}
                    onChange={(v) => setForm({ ...form, studentId: v })}
                    options={school.students
                      .filter((s) => s.status === "Active")
                      .map((s) => ({
                        value: s.id,
                        label: `${s.name} · ${s.roll} · ${s.class_name}`,
                      }))}
                  />
                  <FieldInput
                    field={{
                      key: "leavingReference",
                      label: "Office receipt / application reference",
                    }}
                    value={form.referenceId}
                    onChange={(v) => setForm({ ...form, referenceId: v })}
                  />
                </>
              ) : (
                <>
                  <FieldInput
                    field={{
                      key: "requestType",
                      label: "Application type",
                      type: "select",
                      options:
                        user.role === "student"
                          ? [...requestTypes]
                          : ["Leave", "Grievance"],
                    }}
                    value={form.type}
                    onChange={(v) =>
                      setForm({ ...form, type: v, referenceId: "" })
                    }
                  />
                  {form.type !== "College leaving" && (
                    <FieldInput
                      field={{
                        key: "requestTitle",
                        label:
                          form.type === "Certificate"
                            ? "Certificate type / purpose"
                            : "Title",
                      }}
                      value={form.title}
                      onChange={(v) => setForm({ ...form, title: v })}
                    />
                  )}
                </>
              )}
              {form.type === "College leaving" && (
                <FieldInput
                  field={{
                    key: "leavingDate",
                    label: form.officeEntry
                      ? "Date received by Office"
                      : "Requested leaving date",
                    type: "date",
                  }}
                  value={form.fromDate}
                  onChange={(v) => setForm({ ...form, fromDate: v })}
                />
              )}
              {form.type === "Leave" && (
                <>
                  <FieldInput
                    field={{ key: "fromDate", label: "From", type: "date" }}
                    value={form.fromDate}
                    onChange={(v) => setForm({ ...form, fromDate: v })}
                  />
                  <FieldInput
                    field={{ key: "toDate", label: "To", type: "date" }}
                    value={form.toDate}
                    onChange={(v) => setForm({ ...form, toDate: v })}
                  />
                </>
              )}
              {["Scholarship", "Placement"].includes(form.type) && (
                <FieldInput
                  field={{
                    key: "referenceId",
                    label: "Open opportunity",
                    type: "select",
                  }}
                  value={form.referenceId}
                  onChange={(v) => setForm({ ...form, referenceId: v })}
                  options={school.records
                    .filter(
                      (r) =>
                        r.kind ===
                          (form.type === "Scholarship"
                            ? "scholarships"
                            : "placements") &&
                        r.data.status === "Open" &&
                        String(r.data.deadline) >= today(),
                    )
                    .map((r) => ({ value: r.id, label: String(r.data.title) }))}
                />
              )}
              <FieldInput
                field={{
                  key: "requestDetails",
                  label: "Details / reason",
                  type: "textarea",
                }}
                value={form.details}
                onChange={(v) => setForm({ ...form, details: v })}
              />
            </div>
            {form.officeEntry && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  required
                  checked={form.confirmReceived}
                  onChange={(e) =>
                    setForm({ ...form, confirmReceived: e.target.checked })
                  }
                />{" "}
                I received the student's signed leaving application and checked
                their identity.
              </label>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <p className="form-hint">
              Grievances are visible to you and college leadership. Office staff
              handle certificates and applications; Heads of Department can
              review leave within their scope.
            </p>
            {form.type === "College leaving" && (
              <p className="hint-box">
                The Office records or verifies the application. The Principal
                then decides whether to remove the student from active enrolment
                and close portal access. College records are retained.
              </p>
            )}
            <div className="form-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => setForm(null)}
                disabled={busy}
              >
                Cancel
              </button>
              <button className="btn primary" disabled={busy}>
                Submit application
              </button>
            </div>
          </form>
        </Modal>
      )}
      {detail && (
        <Modal
          title="Application details"
          onClose={() => !busy && setDetail(null)}
        >
          <div className="print-record">
            <p className="eyebrow">{collegeName}</p>
            <h2>{detail.title}</h2>
            <p>
              {detail.owner_name} · {detail.type} ·{" "}
              <Badge>{detail.status}</Badge>
            </p>
            <p className="preserve-lines">{detail.details}</p>
            {detail.from_date && (
              <p>
                {detail.from_date}
                {detail.to_date ? ` to ${detail.to_date}` : ""}
              </p>
            )}
            <p>
              <strong>Response:</strong> {detail.response || "Awaiting review"}
            </p>
            <small>Reference: {detail.id}</small>
            {detail.type === "College leaving" && detail.reference_id && (
              <p>Office receipt: {detail.reference_id}</p>
            )}
            {detail.type === "College leaving" &&
              detail.status === "Fulfilled" && (
                <p>
                  Student removed from active enrolment. Portal access closed;
                  college records retained.
                </p>
              )}
          </div>
          {detail.reviewActions.length > 0 ? (
            <form onSubmit={review}>
              <FieldInput
                field={{
                  key: "decision",
                  label: "Decision",
                  type: "select",
                  options: detail.reviewActions,
                }}
                value={decision}
                onChange={setDecision}
                options={detail.reviewActions.map((value) => ({
                  value,
                  label:
                    detail.type === "College leaving"
                      ? value === "Fulfilled"
                        ? "Remove from active enrolment"
                        : value === "In review"
                          ? "Office verified — send to Principal"
                          : value
                      : value,
                }))}
              />
              {detail.type === "College leaving" &&
                decision === "Fulfilled" && (
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      required
                      checked={confirmRemoval}
                      onChange={(e) => setConfirmRemoval(e.target.checked)}
                    />{" "}
                    Remove {detail.owner_name} from active enrolment and revoke
                    their portal login. Receipts, results and documents will
                    remain archived.
                  </label>
                )}
              <FieldInput
                field={{
                  key: "decisionNote",
                  label: "Decision note / issued document reference",
                  type: "textarea",
                }}
                value={response}
                onChange={setResponse}
              />
              {error && <p className="error">{error}</p>}
              <div className="form-actions">
                <button className="btn primary" disabled={busy}>
                  {detail.type === "College leaving" && decision === "Fulfilled"
                    ? "Remove student from college"
                    : "Save decision"}
                </button>
              </div>
            </form>
          ) : (
            <div className="form-actions">
              <button className="btn secondary" onClick={() => window.print()}>
                Print application record
              </button>
              {detail.owner_id === user.id &&
                ["Submitted", "In review"].includes(detail.status) && (
                  <button
                    className="btn danger"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await mutate({
                          action: "withdraw-request",
                          id: detail.id,
                          currentStatus: detail.status,
                        })
                      )
                        setDetail(null);
                    }}
                  >
                    Withdraw application
                  </button>
                )}
            </div>
          )}
          {!detail.reviewActions.length && error && (
            <p className="error">{error}</p>
          )}
        </Modal>
      )}
    </>
  );
}
