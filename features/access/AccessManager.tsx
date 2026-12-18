"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { StaffDetails } from "@/features/staff/StaffDetails";
import { staffRoles, type StaffDetail } from "@/lib/staff-registration";
import { Choices } from "./Choices";
import { DepartmentForm } from "./DepartmentForm";
import { api, niceDate } from "@/lib/utils";
import { roleLabels, accountRoles, accessDescriptions } from "@/lib/access";
import type { AccountStatus, Department, Role, SchoolData } from "@/lib/types";
import {
  Badge,
  Empty,
  FieldInput,
  Modal,
  Panel,
} from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
interface Account {
  protected?: boolean;
  staffRegistration?: boolean;
  removedAt?: string | null;
  id: string;
  name: string;
  email: string;
  role: Role;
  status: AccountStatus;
  departmentId: string | null;
  assignedClasses: string[];
  assignedSubjects: string[];
  studentId: string | null;
  admissionRequest: string;
  phone: string;
  reviewNote: string;
  createdAt: string;
}
interface AccessData {
  currentUserId?: string;
  currentUserRole?: Role;
  accounts: Account[];
  departments: Department[];
  subjects: string[];
  classes: string[];
  audit: {
    id: string;
    action: string;
    actor_name: string;
    target_name: string;
    created_at: string;
    details: any;
  }[];
}
export function AccessManager({
  data,
  view,
  onChanged,
}: {
  data: SchoolData;
  view: "accounts" | "departments";
  onChanged: () => Promise<void>;
}) {
  const [access, setAccess] = useState<AccessData | null>(null),
    [error, setError] = useState(""),
    [loadError, setLoadError] = useState(""),
    [loading, setLoading] = useState(true),
    [group, setGroup] = useState("all"),
    [filter, setFilter] = useState("pending"),
    [search, setSearch] = useState(""),
    [editing, setEditing] = useState<Account | null>(null),
    [form, setForm] = useState<any>({}),
    [department, setDepartment] = useState<Department | "new" | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [reset, setReset] = useState<Account | null>(null),
    [password, setPassword] = useState("");
  const [staffDetail, setStaffDetail] = useState<StaffDetail | null>(null),
    [staffError, setStaffError] = useState(""),
    [staffRetry, setStaffRetry] = useState(0);
  const submitting = useRef(false);
  useEffect(() => {
    let alive = true;
    setStaffDetail(null);
    setStaffError("");
    if (editing?.staffRegistration)
      api<StaffDetail>(`/api/staff?id=${encodeURIComponent(editing.id)}`)
        .then((detail) => {
          if (alive) {
            setStaffDetail(detail);
            setForm((old: any) => ({
              ...old,
              joiningDate:
                detail.joiningDate || detail.profile?.details.joiningDate || "",
              profileVerified: false,
            }));
          }
        })
        .catch((e) => {
          if (alive) setStaffError(e.message);
        });
    return () => {
      alive = false;
    };
  }, [editing?.id, editing?.staffRegistration, staffRetry]);
  const requestVersion = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    try {
      const result = await api<AccessData>("/api/accounts");
      if (version === requestVersion.current) {
        setAccess(result);
        setLoadError("");
      }
      return result;
    } catch (e) {
      if (version === requestVersion.current)
        setLoadError(
          e instanceof Error
            ? e.message
            : "Unable to load departments and accounts.",
        );
      throw e;
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, []);
  const reload = useCallback(() => {
    void refresh().catch(() => {});
  }, [refresh]);
  useEffect(() => {
    reload();
    window.addEventListener("focus", reload);
    return () => {
      requestVersion.current++;
      window.removeEventListener("focus", reload);
    };
  }, [reload, view]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    if (
      !reset &&
      editing?.staffRegistration &&
      form.status === "approved" &&
      (!staffDetail || !form.profileVerified)
    ) {
      setError(
        "Load the complete registration and confirm its details before approval.",
      );
      return;
    }
    if (
      !reset &&
      form.status === "approved" &&
      ["teacher", "hod"].includes(form.role) &&
      (!selectedDepartment?.active || selectedDepartment.type !== "Academic")
    ) {
      setError(
        "Choose an active academic department. You can add one below or reactivate the current department.",
      );
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await api(
        "/api/accounts",
        reset
          ? { action: "reset-password", id: reset.id, password }
          : {
              action: "review",
              id: editing?.id,
              ...form,
              profileRevision: staffDetail?.revision,
            },
      );
      setEditing(null);
      setReset(null);
      setPassword("");
      setNotice("Changes saved. Affected users must sign in again.");
      try {
        await refresh();
        await onChanged();
      } catch {
        setLoadError(
          "Your changes were saved, but the list could not refresh. Select Refresh to reload it.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  function closeEditor() {
    if (busy) return;
    if (department) setDepartment(null);
    else {
      setEditing(null);
      setReset(null);
    }
    setError("");
  }
  function departmentSaved(saved: Department) {
    // Update the exact returned record immediately, including when a refresh fails.
    requestVersion.current++;
    setLoading(false);
    setAccess((previous) =>
      previous
        ? {
            ...previous,
            departments: [
              ...previous.departments.filter((d) => d.id !== saved.id),
              saved,
            ].sort((a, b) => a.name.localeCompare(b.name)),
          }
        : previous,
    );
    const usable =
      saved.active &&
      (!["teacher", "hod"].includes(form.role) || saved.type === "Academic");
    if (editing && usable)
      setForm((previous: any) => ({
        ...previous,
        departmentId: saved.id,
        assignedClasses:
          previous.departmentId === saved.id
            ? previous.assignedClasses.filter((value: string) =>
                saved.classes.includes(value),
              )
            : [],
        assignedSubjects:
          previous.departmentId === saved.id
            ? previous.assignedSubjects.filter((value: string) =>
                saved.subjects.includes(value),
              )
            : [],
      }));
    setDepartment(null);
    setNotice(
      editing && usable
        ? "Department saved and selected. Complete the assignment, then save the access decision."
        : "Department saved.",
    );
    void onChanged().catch(() =>
      setLoadError("Department saved. Refresh to reload the college data."),
    );
    reload();
  }
  function edit(account: Account) {
    setEditing(account);
    setError("");
    setNotice("");
    reload();
    setForm({
      role: account.role,
      status: account.status === "pending" ? "approved" : account.status,
      departmentId: account.departmentId || "",
      assignedClasses: account.assignedClasses,
      assignedSubjects: account.assignedSubjects,
      studentId: account.studentId || "",
      note: account.reviewNote || "",
    });
  }
  function editDepartment(value: Department | "new") {
    setDepartment(value);
    setError("");
    setNotice("");
  }
  const selectedDepartment = access?.departments.find(
    (d) => d.id === form.departmentId,
  );
  const academicRole = ["teacher", "hod"].includes(form.role);
  const availableDepartments = (access?.departments || []).filter(
    (d) => d.active && (!academicRole || d.type === "Academic"),
  );
  const groupedAccounts = (access?.accounts || []).filter((a) =>
    group === "staff"
      ? !["admin", "student"].includes(a.role)
      : group === "students"
        ? a.role === "student"
        : true,
  );
  const accounts = groupedAccounts.filter(
    (a) =>
      (!filter || a.status === filter) &&
      `${a.name} ${a.email} ${roleLabels[a.role]}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const modal = !!editing || !!department || !!reset;
  return (
    <>
      {!modal && (loadError || error) && (
        <div className="error" role="alert">
          {loadError || error}
          <button className="text-button" onClick={reload}>
            {" "}
            Retry
          </button>
        </div>
      )}
      {!modal && notice && (
        <div className="success-note" role="status">
          {notice}
        </div>
      )}
      {view === "accounts" ? (
        <>
          <div className="page-intro">
            <p>
              Review account entries, assign responsibilities and control who
              can sign in.
            </p>
            <div className="row-actions">
              <button
                className="btn secondary"
                disabled={loading}
                onClick={reload}
              >
                <Icon name="RefreshCw" size={17} />
                {loading ? "Refreshing…" : "Refresh"}
              </button>
              <button
                className="btn primary"
                disabled={!access}
                onClick={() => editDepartment("new")}
              >
                <Icon name="Plus" size={17} />
                Add department
              </button>
            </div>
          </div>
          {access && !access.departments.length && (
            <div className="hint-box department-help" role="status">
              <strong>No departments have been created yet.</strong>
              <p>
                Add an academic department for Teachers/HODs or an office for
                support staff. It will appear in the assignment form immediately
                after saving.
              </p>
            </div>
          )}
          <div className="access-counts">
            {(["pending", "approved", "rejected", "suspended"] as const).map(
              (s) => (
                <button
                  className={filter === s ? "selected" : ""}
                  key={s}
                  onClick={() => setFilter(s)}
                >
                  <strong>
                    {groupedAccounts.filter(
                      (a) => a.status === s && a.role !== "admin",
                    ).length ?? 0}
                  </strong>
                  <span>{s}</span>
                </button>
              ),
            )}
          </div>
          <section className="panel">
            <div className="table-toolbar">
              <div className="search-input">
                <Icon name="Search" size={18} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search people, emails or roles…"
                  aria-label="Search accounts"
                />
              </div>
              <select
                aria-label="Account group"
                value={group}
                onChange={(event) => {
                  setGroup(event.target.value);
                  setFilter("");
                }}
              >
                <option value="all">All accounts</option>
                <option value="staff">Staff assignments</option>
                <option value="students">Student accounts</option>
              </select>
              <select
                aria-label="Account status"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All accounts</option>
                {["pending", "approved", "rejected", "suspended"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            {group === "staff" && (
              <p className="form-hint assignment-guidance">
                This list uses college-created staff logins, including approved
                accounts. Payroll staff entries alone do not create login
                access.
              </p>
            )}
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Person</th>
                    <th>Role</th>
                    <th>Department / assignment</th>
                    <th>Status</th>
                    <th>Registered</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.name}</strong>
                        <small>{a.email}</small>
                      </td>
                      <td>{roleLabels[a.role]}</td>
                      <td>
                        {access?.departments.find(
                          (d) => d.id === a.departmentId,
                        )?.name || "Unassigned"}
                        {["teacher", "hod"].includes(a.role) && (
                          <small>
                            {a.role === "hod"
                              ? "Department batches and subjects"
                              : [
                                  a.assignedClasses.join(", "),
                                  a.assignedSubjects.join(", "),
                                ]
                                  .filter(Boolean)
                                  .join(" · ") || "No teaching assignment"}
                          </small>
                        )}
                      </td>
                      <td>
                        <Badge
                          kind={
                            a.status === "approved"
                              ? ""
                              : a.status === "pending"
                                ? "pending"
                                : "neutral"
                          }
                        >
                          {a.removedAt ? "Removed" : a.status}
                        </Badge>
                      </td>
                      <td>{niceDate(a.createdAt.slice(0, 10))}</td>
                      <td>
                        {a.removedAt ? (
                          <span className="muted">Access removed</span>
                        ) : a.protected ||
                          a.role === "admin" ||
                          a.role === "principal" ||
                          a.id === access?.currentUserId ? (
                          <span className="muted">Protected account</span>
                        ) : staffRoles.includes(a.role) &&
                          access?.currentUserRole !== "principal" ? (
                          <span className="muted">
                            Principal manages staff access
                          </span>
                        ) : (
                          <div className="row-actions">
                            <button
                              className="btn tiny"
                              onClick={() => edit(a)}
                            >
                              {a.status === "pending" ? "Review" : "Manage"}
                            </button>
                            <button
                              className="icon-button"
                              aria-label={`Reset password for ${a.name}`}
                              onClick={() => {
                                setReset(a);
                                setPassword("");
                                setError("");
                              }}
                            >
                              <Icon name="KeyRound" size={17} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!accounts.length && (
              <Empty
                title={access ? "No matching accounts" : "Loading accounts…"}
                text={
                  access
                    ? group === "staff"
                      ? "Create the staff account in Staff registration before assigning access. Change the status filter to view other staff accounts."
                      : "New registrations appear here for review. Change the status filter to view approved accounts."
                    : "Please wait."
                }
                icon="ShieldCheck"
              />
            )}
          </section>
          <Panel title="Access history" icon="History">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Person / department</th>
                    <th>Changed by</th>
                    <th>When</th>
                    <th>Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {access?.audit.map((a) => (
                    <tr key={a.id}>
                      <td>{a.action.replaceAll("-", " ")}</td>
                      <td>{a.target_name || a.details.name || "Department"}</td>
                      <td>{a.actor_name || "Applicant"}</td>
                      <td>{new Date(a.created_at).toLocaleString("en-IN")}</td>
                      <td>
                        {a.details.after
                          ? `${roleLabels[a.details.after.role as Role]} · ${a.details.after.status}`
                          : a.details.status || a.details.role || "—"}
                        {a.details.note && <small>{a.details.note}</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!access?.audit.length && (
              <Empty
                title="No access changes yet"
                text="Account decisions and department changes are recorded here."
              />
            )}
          </Panel>
        </>
      ) : (
        <>
          <div className="page-intro">
            <p>
              Create academic departments and college offices, then assign
              members through Accounts & approvals.
            </p>
            <div className="row-actions">
              <button
                className="btn secondary"
                disabled={loading}
                onClick={reload}
              >
                {loading ? "Refreshing…" : "Refresh"}
              </button>
              <button
                className="btn primary"
                disabled={!access}
                onClick={() => editDepartment("new")}
              >
                <Icon name="Plus" size={17} />
                Add department
              </button>
            </div>
          </div>
          {!access && !loadError && <p role="status">Loading departments…</p>}
          <div className="department-grid">
            {access?.departments.map((d) => (
              <section className="panel department-card" key={d.id}>
                <div className="notice-top">
                  <span className="stat-icon">
                    <Icon
                      name={d.type === "Academic" ? "BookOpen" : "Contact"}
                    />
                  </span>
                  <Badge kind={d.active ? "" : "neutral"}>
                    {d.active ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <h2>{d.name}</h2>
                <p className="muted">
                  {d.code} · {d.type}
                </p>
                <p>
                  {
                    access.accounts.filter(
                      (a) => a.departmentId === d.id && a.status === "approved",
                    ).length
                  }{" "}
                  approved members
                </p>
                {d.type === "Academic" && (
                  <>
                    <small>HEAD OF DEPARTMENT</small>
                    <p>
                      {access.accounts
                        .filter(
                          (a) =>
                            a.departmentId === d.id &&
                            a.role === "hod" &&
                            a.status === "approved",
                        )
                        .map((a) => a.name)
                        .join(", ") || "Not assigned yet"}
                    </p>
                    <small>SEMESTER BATCHES</small>
                    <p>{d.classes.join(", ") || "None"}</p>
                    <small>SUBJECTS</small>
                    <p>{d.subjects.join(", ") || "None"}</p>
                  </>
                )}
                <button
                  className="btn secondary"
                  onClick={() => editDepartment(d)}
                >
                  Edit department
                </button>
              </section>
            ))}
          </div>
          {access && !access.departments.length && (
            <section className="panel">
              <Empty
                title="Create your first department"
                text="Choose Add department. You can add college subjects directly in the department form."
                icon="School"
              />
            </section>
          )}
        </>
      )}
      {modal && (
        <Modal
          title={
            department
              ? department === "new"
                ? "Add department"
                : "Edit department"
              : reset
                ? `Reset password · ${reset.name}`
                : `Review access · ${editing?.name}`
          }
          onClose={closeEditor}
        >
          {department ? (
            <DepartmentForm
              key={department === "new" ? "new" : department.id}
              department={department}
              subjects={access?.subjects || []}
              classOptions={(access?.classes || []).filter((name) => {
                const ownId = department === "new" ? "" : department.id;
                if (department !== "new" && department.classes.includes(name))
                  return true;
                const cohort = data.records.find(
                  (r) => r.kind === "cohorts" && r.data.name === name,
                );
                const owner = data.records.find(
                  (r) => r.id === cohort?.data.programmeId,
                )?.data.departmentId;
                return (
                  (!owner || owner === ownId) &&
                  !access?.departments.some(
                    (d) =>
                      d.id !== ownId &&
                      d.type === "Academic" &&
                      d.classes.includes(name),
                  )
                );
              })}
              defaultType={
                editing && ["clerk", "accountant"].includes(form.role)
                  ? "Office"
                  : "Academic"
              }
              onSaved={departmentSaved}
              onSubjectsChanged={async () => {
                await refresh();
                await onChanged();
              }}
              onCancel={closeEditor}
              onBusyChange={setBusy}
            />
          ) : (
            <form onSubmit={submit}>
              {notice && (
                <p className="success-note" role="status">
                  {notice}
                </p>
              )}
              {loadError && (
                <div className="error" role="alert">
                  {loadError}
                </div>
              )}
              {reset ? (
                <>
                  <p className="muted">
                    Set a temporary password with at least 12 characters and
                    share it privately. It expires after 7 days and must be
                    changed at first sign-in. Approval status stays the same.
                  </p>
                  <FieldInput
                    field={{
                      key: "password",
                      label: "New password",
                      type: "password",
                      minLength: 12,
                    }}
                    value={password}
                    onChange={setPassword}
                  />
                </>
              ) : (
                <>
                  <div className="review-person">
                    <strong>{editing?.email}</strong>
                    <p>
                      Requested role: {editing && roleLabels[editing.role]}
                      {editing?.admissionRequest &&
                        ` · Admission: ${editing.admissionRequest}`}
                    </p>
                    <p>{editing?.phone || "No phone supplied"}</p>
                  </div>
                  {editing?.staffRegistration && (
                    <div className="staff-review">
                      {staffError ? (
                        <p className="error" role="alert">
                          {staffError}{" "}
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => setStaffRetry((value) => value + 1)}
                          >
                            Reload registration
                          </button>
                        </p>
                      ) : !staffDetail ? (
                        <p role="status">
                          Loading complete staff registration…
                        </p>
                      ) : (
                        <>
                          <details open>
                            <summary>
                              Complete registration & private documents
                            </summary>
                            <StaffDetails detail={staffDetail} />
                          </details>
                          {form.status === "approved" && (
                            <>
                              <FieldInput
                                field={{
                                  key: "joiningDate",
                                  label: "Confirmed joining date",
                                  type: "date",
                                }}
                                value={form.joiningDate}
                                onChange={(value) =>
                                  setForm({ ...form, joiningDate: value })
                                }
                              />
                              <label className="staff-check">
                                <input
                                  type="checkbox"
                                  required
                                  checked={!!form.profileVerified}
                                  onChange={(event) =>
                                    setForm({
                                      ...form,
                                      profileVerified: event.target.checked,
                                    })
                                  }
                                />
                                I have reviewed this registration and its
                                supporting documents and approve the staff
                                member’s joining.
                              </label>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  )}
                  <div className="form-grid">
                    <FieldInput
                      field={{
                        key: "role",
                        label: "Granted role",
                        type: "select",
                      }}
                      value={form.role}
                      onChange={(v) =>
                        setForm({
                          ...form,
                          role: v,
                          assignedClasses: [],
                          assignedSubjects: [],
                        })
                      }
                      options={(editing?.role === "student"
                        ? ["student"]
                        : accountRoles.filter(
                            (r) => r !== "student" && r !== "principal",
                          )
                      ).map((r) => ({
                        value: r,
                        label: roleLabels[r as Role],
                      }))}
                    />
                    <FieldInput
                      field={{
                        key: "status",
                        label: "Decision",
                        type: "select",
                        options: [
                          "approved",
                          "pending",
                          "rejected",
                          "suspended",
                        ],
                      }}
                      value={form.status}
                      onChange={(v) => setForm({ ...form, status: v })}
                    />
                    {form.role !== "student" && (
                      <FieldInput
                        field={{
                          key: "departmentId",
                          label: "Department / office",
                          type: "select",
                          required:
                            form.status === "approved" &&
                            (academicRole || !!editing?.staffRegistration),
                        }}
                        value={form.departmentId}
                        options={(access?.departments || []).map((d) => ({
                          value: d.id,
                          label: `${d.name} · ${d.type}${!d.active ? " (inactive)" : academicRole && d.type !== "Academic" ? " (office roles only)" : ""}`,
                          disabled:
                            !d.active ||
                            (academicRole && d.type !== "Academic"),
                        }))}
                        onChange={(value) =>
                          setForm({
                            ...form,
                            departmentId: value,
                            assignedClasses: [],
                            assignedSubjects: [],
                          })
                        }
                      />
                    )}
                  </div>
                  {form.role !== "student" && (
                    <div className="department-help">
                      {!availableDepartments.length && (
                        <p role="status">
                          <strong>
                            {academicRole
                              ? "No active academic departments available."
                              : "No active departments available."}
                          </strong>{" "}
                          Add one below
                          {access?.departments.length
                            ? " or edit an existing department to activate it"
                            : ""}
                          .
                        </p>
                      )}
                      {academicRole && (
                        <p className="form-hint">
                          Teachers and HODs need an active Academic department.
                          Office departments are shown for reference.
                        </p>
                      )}
                      {selectedDepartment &&
                        (!selectedDepartment.active ||
                          (academicRole &&
                            selectedDepartment.type !== "Academic")) && (
                          <p className="error" role="alert">
                            The current department is{" "}
                            {selectedDepartment.active
                              ? "an Office department"
                              : "inactive"}
                            .{" "}
                            {academicRole
                              ? "Choose or configure an active Academic department before approving this account."
                              : "Choose an active department, or leave the office assignment empty."}
                          </p>
                        )}
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn secondary"
                          disabled={busy || !access}
                          onClick={() => editDepartment("new")}
                        >
                          Add department
                        </button>
                        {selectedDepartment && (
                          <button
                            type="button"
                            className="btn secondary"
                            disabled={busy}
                            onClick={() => editDepartment(selectedDepartment)}
                          >
                            Edit selected department
                          </button>
                        )}
                        <button
                          type="button"
                          className="text-button"
                          disabled={loading || busy}
                          onClick={reload}
                        >
                          {loading ? "Refreshing…" : "Refresh departments"}
                        </button>
                      </div>
                    </div>
                  )}
                  {form.role === "teacher" && (
                    <>
                      <Choices
                        label="Assigned batches"
                        values={selectedDepartment?.classes || []}
                        selected={form.assignedClasses}
                        onChange={(v) =>
                          setForm({ ...form, assignedClasses: v })
                        }
                      />
                      <Choices
                        label="Assigned subjects"
                        values={selectedDepartment?.subjects || []}
                        selected={form.assignedSubjects}
                        onChange={(v) =>
                          setForm({ ...form, assignedSubjects: v })
                        }
                      />
                    </>
                  )}
                  {form.role === "hod" && (
                    <div className="hint-box">
                      Department access:{" "}
                      {selectedDepartment?.classes.join(", ") ||
                        "Select a department"}
                      <br />
                      {selectedDepartment?.subjects.join(", ")}
                    </div>
                  )}
                  {form.role === "student" && (
                    <FieldInput
                      field={{
                        key: "studentId",
                        label: "Link student admission",
                        type: "select",
                        required: form.status === "approved",
                      }}
                      value={form.studentId}
                      options={data.students
                        .filter(
                          (s) =>
                            s.email.toLowerCase() ===
                            editing?.email.toLowerCase(),
                        )
                        .map((s) => ({
                          value: s.id,
                          label: `${s.name} · ${s.roll}`,
                        }))}
                      onChange={(v) => setForm({ ...form, studentId: v })}
                    />
                  )}
                  <div className="hint-box">
                    {accessDescriptions[form.role as Role]}
                  </div>
                  <FieldInput
                    field={{
                      key: "note",
                      label: "Review note / reason",
                      type: "textarea",
                      required: ["rejected", "suspended"].includes(form.status),
                    }}
                    value={form.note}
                    onChange={(v) => setForm({ ...form, note: v })}
                  />
                </>
              )}
              {error && (
                <div className="error" role="alert">
                  {error}
                </div>
              )}
              <div className="form-actions">
                <button
                  type="button"
                  className="btn secondary"
                  disabled={busy}
                  onClick={closeEditor}
                >
                  Cancel
                </button>
                <button
                  className="btn primary"
                  disabled={
                    busy ||
                    (!reset &&
                      !!editing?.staffRegistration &&
                      form.status === "approved" &&
                      (!staffDetail || !form.profileVerified))
                  }
                >
                  {busy
                    ? "Saving…"
                    : reset
                      ? "Reset password"
                      : "Save access decision"}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}
