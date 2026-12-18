"use client";
import { useState } from "react";
import type {
  SchoolData,
  SchoolRecord,
  StudentCredentials,
  User,
} from "@/lib/types";
import { batchOptions } from "@/lib/college";
import { modules } from "@/lib/config";
import { csvDownload, rupees, today } from "@/lib/utils";
import { Badge, Empty, FieldInput, Modal } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
export type Mutate = (
  body: Record<string, any>,
  message?: string,
) => Promise<{ credentials?: StudentCredentials } | void>;
export function recordValue(key: string, value: unknown, data: SchoolData) {
  if (["amount", "salary"].includes(key)) return rupees(value);
  if (key === "studentId")
    return data.students.find((s) => s.id === value)?.name || "Unknown student";
  if (key === "staffId")
    return (
      data.records.find((s) => s.id === value)?.data.name || "Unknown staff"
    );
  if (key === "departmentId")
    return data.departments?.find((d) => d.id === value)?.name || "Unassigned";
  if (key === "programmeId")
    return (
      data.records.find((r) => r.id === value)?.data.name || "Unknown programme"
    );
  if (key === "teacherId")
    return (
      data.faculty?.find((r) => r.id === value)?.name || "Faculty unavailable"
    );
  if (key === "examId") {
    const exam = data.records.find((s) => s.id === value);
    return exam ? `${exam.data.name} · ${exam.data.subject}` : "Unknown exam";
  }
  return String(value ?? "—");
}
export function RecordManager({
  kind,
  data,
  mutate,
  readOnly = false,
  canDelete = true,
  user,
}: {
  kind: string;
  data: SchoolData;
  mutate: Mutate;
  readOnly?: boolean;
  canDelete?: boolean;
  user?: User;
}) {
  const baseConfig = modules[kind];
  const config = {
    ...baseConfig,
    fields: baseConfig.fields.map((f) =>
      user && ["teacher", "hod"].includes(user.role)
        ? f.key === "className"
          ? { ...f, options: user.assignedClasses }
          : f.key === "subject"
            ? { ...f, type: "select" as const, options: user.assignedSubjects }
            : f
        : f.key === "className"
          ? { ...f, options: batchOptions(data) }
          : f.key === "subject"
            ? {
                ...f,
                type: "select" as const,
                options: data.records
                  .filter((r) => r.kind === "subjects")
                  .map((r) => String(r.data.name)),
              }
            : f,
    ),
  };
  const [search, setSearch] = useState(""),
    [editing, setEditing] = useState<SchoolRecord | "new" | null>(null),
    [form, setForm] = useState<Record<string, any>>({}),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [viewing, setViewing] = useState<SchoolRecord | null>(null),
    [deleting, setDeleting] = useState<SchoolRecord | null>(null);
  const rows = data.records.filter(
    (r) =>
      r.kind === kind &&
      JSON.stringify(r.data).toLowerCase().includes(search.toLowerCase()),
  );
  function edit(row: SchoolRecord | "new") {
    setForm(
      row === "new"
        ? Object.fromEntries(
            config.fields.map((f) => [f.key, f.type === "date" ? today() : ""]),
          )
        : { ...row.data },
    );
    setError("");
    setEditing(row);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await mutate(
        {
          action: "record",
          kind,
          id: editing !== "new" ? editing?.id : undefined,
          data: form,
        },
        `${config.singular} saved`,
      );
      setEditing(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    setSaving(true);
    try {
      await mutate(
        { action: "delete-record", kind, id: deleting?.id },
        `${config.singular} deleted`,
      );
      setDeleting(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  const options = (key: string) =>
    key === "departmentId"
      ? data.departments
          ?.filter((d) => d.type === "Academic" && d.active)
          .map((d) => ({ value: d.id, label: d.name }))
      : key === "programmeId"
        ? data.records
            .filter(
              (r) => r.kind === "programmes" && r.data.status === "Active",
            )
            .map((r) => ({ value: r.id, label: String(r.data.name) }))
        : key === "teacherId"
          ? data.faculty?.map((r) => ({ value: r.id, label: r.name }))
          : key === "studentId"
            ? data.students
                .filter((s) => s.status === "Active")
                .map((s) => ({
                  value: s.id,
                  label: `${s.name} · ${s.class_name}`,
                }))
            : key === "examId"
              ? data.records
                  .filter((r) => r.kind === "exams")
                  .map((r) => ({
                    value: r.id,
                    label: `${r.data.name} · ${r.data.subject} · ${r.data.className}`,
                  }))
              : key === "staffId"
                ? data.records
                    .filter((r) => r.kind === "staff")
                    .map((r) => ({ value: r.id, label: String(r.data.name) }))
                : undefined;
  return (
    <>
      <div className="page-intro">
        <p>{config.description}</p>
        {!readOnly && (
          <button className="btn primary" onClick={() => edit("new")}>
            <Icon name="Plus" size={18} /> Add {config.singular.toLowerCase()}
          </button>
        )}
      </div>
      {kind === "notices" && readOnly ? (
        <div className="notice-grid">
          {rows.length ? (
            rows.map((r) => (
              <article className="panel notice-large" key={r.id}>
                <div className="notice-top">
                  <span className="notice-symbol">
                    <Icon name="Bell" />
                  </span>
                  <span className="muted">{r.data.date}</span>
                </div>
                <h2>{r.data.title}</h2>
                <p>{r.data.body}</p>
                <Badge>{r.data.audience}</Badge>
              </article>
            ))
          ) : (
            <Empty
              title="No notices yet"
              text="New college announcements will appear here."
            />
          )}
        </div>
      ) : (
        <section className="panel">
          <div className="table-toolbar">
            <div className="search-input">
              <Icon name="Search" size={18} />
              <input
                aria-label="Search records"
                placeholder={`Search ${config.title.toLowerCase()}…`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <button
              className="btn secondary"
              disabled={!rows.length}
              onClick={() =>
                csvDownload(
                  kind,
                  rows.map((r) =>
                    Object.fromEntries(
                      config.columns.map((k) => [
                        k,
                        recordValue(k, r.data[k], data),
                      ]),
                    ),
                  ),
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
                  {config.columns.map((c) => (
                    <th key={c}>
                      {config.fields.find((f) => f.key === c)?.label}
                    </th>
                  ))}
                  <th className="align-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    {config.columns.map((c, i) => (
                      <td key={c} className={i === 0 ? "strong" : ""}>
                        {c === "status" || c === "audience" ? (
                          <Badge
                            kind={r.data[c] === "Inactive" ? "neutral" : ""}
                          >
                            {r.data[c]}
                          </Badge>
                        ) : (
                          recordValue(c, r.data[c], data)
                        )}
                      </td>
                    ))}
                    <td>
                      <div className="row-actions">
                        <button
                          className="btn tiny"
                          onClick={() => setViewing(r)}
                        >
                          View
                        </button>
                        {!readOnly && (
                          <>
                            <button
                              className="icon-button"
                              aria-label={`Edit ${config.singular}`}
                              onClick={() => edit(r)}
                            >
                              <Icon name="PencilLine" size={17} />
                            </button>
                            {canDelete && (
                              <button
                                className="icon-button danger-text"
                                aria-label={`Delete ${config.singular}`}
                                onClick={() => {
                                  setError("");
                                  setDeleting(r);
                                }}
                              >
                                <Icon name="Trash2" size={17} />
                              </button>
                            )}
                          </>
                        )}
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
                search
                  ? "No matching records"
                  : `No ${config.title.toLowerCase()} yet`
              }
              text={
                readOnly
                  ? "Your college will publish records here."
                  : `Add your first ${config.singular.toLowerCase()} to get started.`
              }
            />
          )}
          <div className="table-bottom">
            {rows.length} record{rows.length !== 1 ? "s" : ""}
          </div>
        </section>
      )}
      {viewing && (
        <Modal
          title={config.singular + " details"}
          onClose={() => setViewing(null)}
        >
          <dl className="record-details">
            {config.fields.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>{recordValue(f.key, viewing.data[f.key], data) || "—"}</dd>
              </div>
            ))}
          </dl>
          <div className="form-actions">
            <button className="btn secondary" onClick={() => setViewing(null)}>
              Close
            </button>
            {user?.role === "student" &&
              ["scholarships", "placements"].includes(kind) && (
                <a
                  href="#services"
                  className="btn primary"
                  onClick={() => setViewing(null)}
                >
                  Open student applications
                </a>
              )}
          </div>
        </Modal>
      )}
      {editing && (
        <Modal
          title={`${editing === "new" ? "Add" : "Edit"} ${config.singular.toLowerCase()}`}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={save}>
            <div className="form-grid">
              {config.fields.map((f) => (
                <FieldInput
                  key={f.key}
                  field={f}
                  value={form[f.key]}
                  options={options(f.key)}
                  onChange={(v) => setForm({ ...form, [f.key]: v })}
                />
              ))}
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button
                type="button"
                className="btn secondary"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
              <button className="btn primary" disabled={saving}>
                {saving ? "Saving…" : "Save " + config.singular.toLowerCase()}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal
          title={`Delete ${config.singular.toLowerCase()}?`}
          onClose={() => setDeleting(null)}
        >
          <p>This record will be permanently removed.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button className="btn secondary" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button className="btn danger" onClick={remove} disabled={saving}>
              Delete record
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
