import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, FieldInput, Modal, Panel } from "@/components/ui/Primitives";
import { api } from "@/lib/utils";
import { roleLabels } from "@/lib/access";
import type { User } from "@/lib/types";
import {
  canRegisterStaff,
  type StaffDetail,
  type StaffSummary,
} from "@/lib/staff-registration";
import { StaffRegistration, type StaffDirectory } from "./StaffRegistration";
import { StaffDetails } from "./StaffDetails";

export function StaffWorkspace({
  user,
  navigate,
}: {
  user: User;
  navigate: (page: string) => void;
}) {
  const [data, setData] = useState<StaffDirectory | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [department, setDepartment] = useState("");
  const [editor, setEditor] = useState<StaffDetail | "new" | null>(null),
    [selected, setSelected] = useState<StaffDetail | null>(null),
    [removing, setRemoving] = useState<StaffSummary | null>(null),
    [reason, setReason] = useState(""),
    [confirmEmail, setConfirmEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [removeError, setRemoveError] = useState("");
  const deleting = useRef(false),
    request = useRef(0);
  const allowed = canRegisterStaff(user.role);
  const refresh = useCallback(async () => {
    const version = ++request.current;
    const result = await api<StaffDirectory>("/api/staff");
    if (version === request.current) setData(result);
  }, []);
  useEffect(() => {
    if (allowed) void refresh().catch((e) => setError(e.message));
    return () => {
      request.current++;
    };
  }, [refresh, allowed]);
  async function open(person: StaffSummary, edit = false) {
    setBusy(true);
    setError("");
    try {
      const detail = await api<StaffDetail>(
        `/api/staff?id=${encodeURIComponent(person.id)}`,
      );
      if (edit) setEditor(detail);
      else setSelected(detail);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not load this registration.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove(event: React.FormEvent) {
    event.preventDefault();
    if (deleting.current || !removing) return;
    deleting.current = true;
    setBusy(true);
    setRemoveError("");
    try {
      await api("/api/staff", {
        action: "remove",
        id: removing.id,
        reason,
        confirmEmail,
      });
      setRemoving(null);
      setSelected(null);
      setNotice(
        "Staff access removed. Attendance and audit history have been retained.",
      );
      try {
        await refresh();
      } catch {
        setError(
          "Removal saved. Refresh the staff register to see its latest status.",
        );
      }
    } catch (e) {
      setRemoveError(
        e instanceof Error ? e.message : "Could not remove this account.",
      );
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  }
  if (!allowed)
    return (
      <p className="error" role="alert">
        Staff registration is available to the College Office and Principal.
      </p>
    );
  if (editor && data)
    return (
      <StaffRegistration
        key={editor === "new" ? "new" : editor.id}
        data={data}
        existing={editor === "new" ? undefined : editor}
        onCancel={() => setEditor(null)}
        onSaved={(message) => {
          setEditor(null);
          setNotice(message);
          void refresh().catch(() =>
            setError("Registration saved. Refresh to see its latest status."),
          );
        }}
      />
    );
  const rows = (data?.staff || []).filter(
    (row) =>
      `${row.name} ${row.email} ${row.employeeNumber} ${row.designation}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!status || (row.removedAt ? "removed" : row.status) === status) &&
      (!department || row.departmentId === department),
  );
  return (
    <>
      <div className="page-intro">
        <p>
          Register teachers, HODs and college staff. Every application requires
          Principal approval before joining and portal access.
        </p>
        <div className="row-actions">
          {user.role === "principal" && (
            <button
              className="btn secondary"
              onClick={() => navigate("accounts")}
            >
              Accounts & approvals
            </button>
          )}
          <button
            className="btn primary"
            disabled={!data || busy}
            onClick={() => {
              setEditor("new");
              setError("");
            }}
          >
            Register staff
          </button>
        </div>
      </div>
      {notice && (
        <div className="success-note" role="status">
          {notice}
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Panel
        title="Staff register"
        icon="Contact"
        action={
          <button
            className="text-button"
            disabled={busy}
            onClick={() => {
              setError("");
              void refresh().catch((e) => setError(e.message));
            }}
          >
            Refresh
          </button>
        }
      >
        <div className="padded form-grid">
          <FieldInput
            field={{
              key: "staffSearch",
              label: "Find a staff member",
              required: false,
            }}
            value={search}
            onChange={setSearch}
          />
          <FieldInput
            field={{
              key: "staffStatus",
              label: "Status",
              type: "select",
              required: false,
            }}
            value={status}
            options={[
              "pending",
              "approved",
              "rejected",
              "suspended",
              "removed",
            ].map((value) => ({ value, label: value }))}
            onChange={setStatus}
          />
          <FieldInput
            field={{
              key: "staffDepartment",
              label: "Department / office",
              type: "select",
              required: false,
            }}
            value={department}
            options={data?.departments.map((d) => ({
              value: d.id,
              label: d.name,
            }))}
            onChange={setDepartment}
          />
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Staff member</th>
                <th>Post & department</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.name}</strong>
                    <small>{row.email}</small>
                    <small>{row.employeeNumber || "Existing account"}</small>
                  </td>
                  <td>
                    {row.designation || roleLabels[row.role]}
                    <small>{row.departmentName}</small>
                  </td>
                  <td>
                    <Badge kind={row.status === "pending" ? "pending" : ""}>
                      {row.removedAt ? "Removed" : row.status}
                    </Badge>
                    {row.reviewNote && <small>{row.reviewNote}</small>}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn tiny"
                        disabled={busy}
                        onClick={() => void open(row)}
                      >
                        View registration
                      </button>
                      {row.canEdit && (
                        <button
                          className="btn tiny"
                          disabled={busy}
                          onClick={() => void open(row, true)}
                        >
                          Correct & resubmit
                        </button>
                      )}
                      {user.role === "principal" && row.canRemove && (
                        <button
                          className="btn tiny danger-text"
                          disabled={busy}
                          onClick={() => {
                            setRemoving(row);
                            setReason("");
                            setConfirmEmail("");
                            setRemoveError("");
                          }}
                        >
                          Remove account
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <p className="padded muted">
            {data
              ? "No matching staff registrations."
              : "Loading staff register…"}
          </p>
        )}
        <p className="padded form-hint">
          Office can submit and correct pending or rejected registrations. Only
          the Principal approves joining, changes approved access or removes
          staff accounts.
        </p>
      </Panel>
      {selected && (
        <Modal
          title="Staff registration details"
          onClose={() => setSelected(null)}
        >
          <StaffDetails detail={selected} />
        </Modal>
      )}
      {removing && (
        <Modal
          title={`Remove staff access · ${removing.name}`}
          onClose={() => {
            if (!busy) setRemoving(null);
          }}
        >
          <form onSubmit={remove}>
            <fieldset disabled={busy} className="admission-fields">
              <p>
                Removing this account immediately blocks sign-in and ends its
                active sessions. The registration, documents, attendance and
                audit history remain available for college records.
              </p>
              <FieldInput
                field={{
                  key: "staffRemovalReason",
                  label: "Removal reason",
                  type: "textarea",
                }}
                value={reason}
                onChange={setReason}
              />
              <FieldInput
                field={{
                  key: "staffConfirmEmail",
                  label: `Type ${removing.email} to confirm`,
                  type: "email",
                }}
                value={confirmEmail}
                onChange={setConfirmEmail}
              />
              {removeError && (
                <p className="error" role="alert">
                  {removeError}
                </p>
              )}
              <div className="form-actions">
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => setRemoving(null)}
                >
                  Cancel
                </button>
                <button
                  className="btn primary"
                  disabled={
                    !reason.trim() ||
                    confirmEmail.trim().toLowerCase() !==
                      removing.email.toLowerCase()
                  }
                >
                  {busy ? "Removing…" : "Confirm removal"}
                </button>
              </div>
            </fieldset>
          </form>
        </Modal>
      )}
    </>
  );
}
