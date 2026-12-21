"use client";
import { useState } from "react";
import type { SchoolData, Student } from "@/lib/types";
import { BatchPicker } from "@/features/college/BatchPicker";
import { batchOptions } from "@/lib/college";
import { money, csvDownload } from "@/lib/utils";
import { Badge, Empty, FieldInput, Modal } from "@/components/ui/Primitives";
import { StudentRegistration } from "@/features/admissions/StudentRegistration";
import { StudentDetails } from "@/features/admissions/StudentDetails";
import { studentFileUrl } from "@/lib/admissions";
import { Icon } from "@/components/ui/Icon";
import type { Mutate } from "./RecordManager";
export { StudentRegistration as StudentForm } from "@/features/admissions/StudentRegistration";
export function Students({
  data,
  mutate,
  archive = false,
  canManageAccess = true,
  canAdmit = false,
  navigate,
  collect,
}: {
  data: SchoolData;
  mutate: Mutate;
  archive?: boolean;
  canManageAccess?: boolean;
  canAdmit?: boolean;
  navigate: (p: string) => void;
  collect: (id: string) => void;
}) {
  const [query, setQuery] = useState(""),
    [classFilter, setClassFilter] = useState(""),
    [editing, setEditing] = useState<Student | null>(null),
    [viewing, setViewing] = useState<Student | null>(null);
  const rows = data.students.filter(
    (s) =>
      (archive ? s.status !== "Active" : s.status === "Active") &&
      (!classFilter || s.class_name === classFilter) &&
      `${s.name} ${s.roll} ${s.guardian}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="page-intro">
        <p>
          {archive
            ? "Graduated and withdrawn students with their retained college records."
            : "Manage admissions, student details and account access."}
        </p>
        {!archive && canAdmit && (
          <button className="btn primary" onClick={() => navigate("admission")}>
            <Icon name="UserPlus" size={18} /> New admission
          </button>
        )}
      </div>
      <section className="panel">
        <div className="table-toolbar">
          <div className="search-input">
            <Icon name="Search" size={18} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search students or admission no.…"
              aria-label="Search students"
            />
          </div>
          <select
            aria-label="Filter by semester batch"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
          >
            <option value="">All batches</option>
            {batchOptions(data).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button
            className="btn secondary"
            disabled={!rows.length}
            onClick={() =>
              csvDownload(
                "students",
                rows.map((s) => ({
                  Name: s.name,
                  Admission: s.roll,
                  Batch: s.class_name,
                  Guardian: s.guardian,
                  Phone: s.phone,
                  Email: s.email,
                  "Assigned fees": s.total_fee / 100,
                  Paid: s.paid / 100,
                  Due: (s.total_fee - s.paid) / 100,
                  Status: s.status,
                })),
              )
            }
          >
            <Icon name="Download" size={17} /> Export
          </button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Semester batch</th>
                <th>Guardian</th>
                <th>Fees due</th>
                <th>Status</th>
                <th className="align-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td>
                    <div className="person">
                      <span className="avatar">
                        {s.profile?.photoId ? (
                          <img src={studentFileUrl(s.profile.photoId)} alt="" />
                        ) : (
                          <>
                            {s.name
                              .split(" ")
                              .map((n) => n[0])
                              .slice(0, 2)
                              .join("")}
                          </>
                        )}
                      </span>
                      <div>
                        <strong>{s.name}</strong>
                        <small>{s.roll}</small>
                      </div>
                    </div>
                  </td>
                  <td>{s.class_name}</td>
                  <td>
                    {s.guardian}
                    <small>{s.phone || "No phone added"}</small>
                  </td>
                  <td className={s.total_fee > s.paid ? "due" : "paid"}>
                    {money(s.total_fee - s.paid)}
                  </td>
                  <td>
                    <Badge kind={archive ? "neutral" : ""}>{s.status}</Badge>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn tiny"
                        onClick={() => setViewing(s)}
                      >
                        View
                      </button>
                      {s.total_fee > s.paid && (
                        <button
                          className="btn tiny"
                          onClick={() => collect(s.id)}
                        >
                          Collect
                        </button>
                      )}
                      <button
                        className="icon-button"
                        onClick={() => setEditing(s)}
                        aria-label={`Edit ${s.name}`}
                      >
                        <Icon name="PencilLine" size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty
            title={
              query
                ? "No matching students"
                : archive
                  ? "No archived students"
                  : "No students yet"
            }
            text={
              archive
                ? "Graduates and students removed after a verified leaving application appear here."
                : "Admit a student to start building your college directory."
            }
          />
        )}
        <div className="table-bottom">
          {rows.length} student{rows.length === 1 ? "" : "s"}
        </div>
      </section>
      {viewing && (
        <Modal
          title="Student registration record"
          onClose={() => setViewing(null)}
        >
          <StudentDetails student={viewing} />
        </Modal>
      )}
      {editing && (
        <Modal title="Edit student" onClose={() => setEditing(null)}>
          <StudentRegistration
            student={editing}
            canManageAccess={canManageAccess}
            data={data}
            mutate={mutate}
            onDone={() => setEditing(null)}
          />
        </Modal>
      )}
    </>
  );
}
export function Promotion({
  data,
  mutate,
}: {
  data: SchoolData;
  mutate: Mutate;
}) {
  const [from, setFrom] = useState(
      () => data.students.find((s) => s.status === "Active")?.class_name || "",
    ),
    [to, setTo] = useState(""),
    [ids, setIds] = useState<string[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const rows = data.students.filter(
    (s) => s.class_name === from && s.status === "Active",
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (from === to)
        throw new Error("Choose a different destination semester batch.");
      await mutate(
        { action: "promote", ids, className: to, fromClassName: from },
        `${ids.length} students moved to the selected semester batch`,
      );
      setIds([]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel padded">
      <h2>Semester progression & batch transfer</h2>
      <p className="muted">
        Existing payments, attendance and results remain attached to each
        student. Assigned fees stay unchanged. Review the destination carefully
        when assigning imported students or transferring between departments.
      </p>
      <form onSubmit={submit}>
        <div className="form-grid">
          <BatchPicker
            data={data}
            name="from"
            label="Current semester batch"
            value={from}
            includeInactive
            onChange={(v) => {
              setFrom(v);
              setIds([]);
              const current = data.records.find(
                (r) => r.kind === "cohorts" && r.data.name === v,
              );
              const next = data.records.find(
                (r) =>
                  r.kind === "cohorts" &&
                  r.data.programmeId === current?.data.programmeId &&
                  Number(r.data.semester) ===
                    Number(current?.data.semester) + 1 &&
                  r.data.session === current?.data.session &&
                  r.data.status === "Active",
              );
              setTo(String(next?.data.name || ""));
            }}
          />
          <BatchPicker
            data={data}
            name="to"
            label="Destination semester batch"
            value={to}
            onChange={setTo}
          />
        </div>
        <div className="selection-list">
          {rows.length ? (
            <>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={ids.length === rows.length}
                  onChange={(e) =>
                    setIds(e.target.checked ? rows.map((s) => s.id) : [])
                  }
                />
                Select all students
              </label>
              {rows.map((s) => (
                <label className="checkbox-row" key={s.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(s.id)}
                    onChange={(e) =>
                      setIds(
                        e.target.checked
                          ? [...ids, s.id]
                          : ids.filter((i) => i !== s.id),
                      )
                    }
                  />
                  {s.name} <small>{s.roll}</small>
                </label>
              ))}
            </>
          ) : (
            <Empty
              title="No students in this batch"
              text="Choose a semester batch with active students."
            />
          )}
        </div>
        {error && <p className="error">{error}</p>}
        <button
          disabled={!ids.length || !to || from === to || busy}
          className="btn primary"
        >
          {busy ? "Moving…" : `Move ${ids.length} students`}
        </button>
      </form>
    </section>
  );
}
