import { paymentNet } from "@/lib/utils";
("use client");
import { StudentDetails } from "@/features/admissions/StudentDetails";
import { useState } from "react";
import { Badge, Empty, FieldInput, Panel } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import { StatCard, MonthlyChart } from "@/components/dashboard/Overview";
import type { SchoolData, User } from "@/lib/types";
import { api, csvDownload, money, rupees, today } from "@/lib/utils";
import type { Mutate } from "./RecordManager";
export function Reports({ data, type }: { data: SchoolData; type: string }) {
  const [from, setFrom] = useState(""),
    [to, setTo] = useState(today());
  const inRange = (d: string) => (!from || d >= from) && d <= to;
  const payments = data.payments.filter((p) => !p.voided && inRange(p.date));
  const expenses = data.records.filter(
    (r) => r.kind === "expenses" && inRange(String(r.data.date)),
  );
  const salaries = data.records.filter(
    (r) => r.kind === "salaries" && inRange(String(r.data.date)),
  );
  const income = payments.reduce((s, p) => s + paymentNet(p), 0),
    spend = [...expenses, ...salaries].reduce(
      (s, r) => s + Math.round(Number(r.data.amount) * 100),
      0,
    );
  const rows =
    type === "salary-report"
      ? salaries.map((r) => ({
          Date: String(r.data.date),
          Type: "Salary",
          Description: String(
            data.records.find((s) => s.id === r.data.staffId)?.data.name ||
              "Staff",
          ),
          Amount: Number(r.data.amount),
        }))
      : [
          ...payments.map((p) => ({
            Date: p.date,
            Type: "Income",
            Description: p.student_name || "",
            Amount: paymentNet(p) / 100,
          })),
          ...expenses.map((r) => ({
            Date: String(r.data.date),
            Type: "Expense",
            Description: String(r.data.name),
            Amount: Number(r.data.amount),
          })),
          ...salaries.map((r) => ({
            Date: String(r.data.date),
            Type: "Salary",
            Description: String(
              data.records.find((s) => s.id === r.data.staffId)?.data.name ||
                "Staff",
            ),
            Amount: Number(r.data.amount),
          })),
        ].sort((a, b) => b.Date.localeCompare(a.Date));
  return (
    <>
      <div className="page-intro">
        <p>
          {type === "session"
            ? "Current student and financial records for your college."
            : type === "salary-report"
              ? "Paid salaries in the selected date range."
              : "Fee income after confirmed refunds, expenses and payroll in the selected date range. Refunds adjust the original receipt; this is not a bank cash-flow statement."}
        </p>
        <button
          className="btn secondary"
          disabled={!rows.length}
          onClick={() => csvDownload(type, rows)}
        >
          <Icon name="Download" size={18} /> Export report
        </button>
      </div>
      <div className="table-toolbar standalone">
        <label className="inline-field">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            max={to}
          />
        </label>
        <label className="inline-field">
          To
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            min={from}
          />
        </label>
        <span className="muted">
          {from || "All records"} — {to}
        </span>
      </div>
      <div className="stats-grid reports-stats">
        <StatCard
          label="Fees collected"
          value={money(income)}
          detail={`${payments.length} payments`}
          icon="IndianRupee"
          tone="green"
        />
        <StatCard
          label="Expenses & payroll"
          value={money(spend)}
          detail={`${expenses.length} expenses · ${salaries.length} salary payments`}
          icon="Receipt"
          tone="orange"
        />
        <StatCard
          label="Net income"
          value={money(income - spend)}
          detail="Collection minus expenses"
          icon="Scale"
          tone={income >= spend ? "teal" : "red"}
        />
      </div>
      {type === "session" && (
        <div className="summary-strip">
          <div>
            <span>Active students</span>
            <strong>
              {data.students.filter((s) => s.status === "Active").length}
            </strong>
          </div>
          <div>
            <span>Passed out</span>
            <strong>
              {data.students.filter((s) => s.status === "Passed out").length}
            </strong>
          </div>
          <div>
            <span>Total outstanding · all time</span>
            <strong className="due">
              {money(
                data.students.reduce((a, s) => a + s.total_fee - s.paid, 0),
              )}
            </strong>
          </div>
        </div>
      )}
      {type === "income" && (
        <Panel title="Collection trend" icon="TrendingUp">
          <MonthlyChart data={{ ...data, payments }} />
        </Panel>
      )}
      <Panel
        title={
          type === "salary-report" ? "Salary payments" : "Financial activity"
        }
        icon="FileChartColumn"
      >
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Description</th>
                <th className="align-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{r.Date}</td>
                  <td>
                    <Badge kind={r.Type === "Income" ? "" : "neutral"}>
                      {r.Type}
                    </Badge>
                  </td>
                  <td className="strong">{r.Description}</td>
                  <td
                    className={
                      "align-right strong " +
                      (r.Type === "Income" ? "paid" : "")
                    }
                  >
                    {rupees(r.Amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty
            title="No activity in this period"
            text="Try a different date range."
          />
        )}
      </Panel>
    </>
  );
}
export function Reminders({
  data,
  notify,
}: {
  data: SchoolData;
  notify: (s: string) => void;
}) {
  const [selected, setSelected] = useState("");
  const students = data.students.filter((s) => s.total_fee > s.paid);
  const student = students.find((s) => s.id === selected);
  const school =
    data.records.find((r) => r.kind === "settings")?.data.name ||
    "Raghunathpur College";
  const draft = student
    ? `Dear ${student.guardian}, this is a friendly reminder that ${student.name} (${student.class_name}) has an outstanding fee balance of ${money(student.total_fee - student.paid)} at ${school}. Please contact the college office to arrange payment. Thank you.`
    : "";
  return (
    <>
      <div className="page-intro">
        <p>
          Prepare a fee reminder for a guardian. Review the message before
          sending it in WhatsApp.
        </p>
      </div>
      <section className="panel padded narrow-panel">
        <FieldInput
          field={{ key: "student", label: "Student", type: "select" }}
          value={selected}
          onChange={setSelected}
          options={students.map((s) => ({
            value: s.id,
            label: `${s.name} · ${money(s.total_fee - s.paid)} due`,
          }))}
        />
        {student ? (
          <>
            <label className="field">
              <span>Message preview</span>
              <textarea value={draft} readOnly rows={6} />
            </label>
            <p className="muted">
              Guardian phone:{" "}
              {student.phone || "Add a phone number in the student record."}
            </p>
            <div className="form-actions">
              <button
                className="btn secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(draft);
                    notify("Reminder copied");
                  } catch {
                    notify(
                      "Copy unavailable. Select the message and copy it manually.",
                    );
                  }
                }}
              >
                <Icon name="Copy" size={18} /> Copy message
              </button>
              {student.phone && (
                <a
                  className="btn primary"
                  href={`https://wa.me/${student.phone.replace(/\D/g, "").length === 10 ? "91" : ""}${student.phone.replace(/\D/g, "")}?text=${encodeURIComponent(draft)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon name="MessageCircle" size={18} /> Open in WhatsApp
                </a>
              )}
            </div>
          </>
        ) : (
          <Empty
            title={students.length ? "Choose a student" : "No outstanding fees"}
            text={
              students.length
                ? "A reminder draft will appear here."
                : "There are no fee reminders to prepare."
            }
            icon="MessageCircle"
          />
        )}
      </section>
    </>
  );
}
export function SettingsView({
  data,
  mutate,
  admin = false,
}: {
  data: SchoolData;
  mutate: Mutate;
  admin?: boolean;
}) {
  const settings = data.records.find((r) => r.kind === "settings")?.data;
  const [form, setForm] = useState<Record<string, any>>({
      name: settings?.name || "Raghunathpur College",
      session: settings?.session || "2026–27",
      phone: settings?.phone || "",
      address: settings?.address || "",
    }),
    [studentId, setStudentId] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await mutate(
        admin
          ? { action: "reset-student-password", studentId, password }
          : { action: "settings", data: form },
        admin
          ? "Student password reset. Existing sessions signed out."
          : "College settings saved",
      );
      if (admin) setPassword("");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel padded narrow-panel">
      <div className="section-heading">
        <span className="stat-icon">
          <Icon name={admin ? "ShieldCheck" : "School"} size={26} />
        </span>
        <div>
          <h2>{admin ? "Student account access" : "College information"}</h2>
          <p>
            {admin
              ? "Reset a student password when they need help signing in."
              : "Details used across the dashboard and receipts."}
          </p>
        </div>
      </div>
      <form onSubmit={submit}>
        {admin ? (
          <>
            <FieldInput
              field={{
                key: "studentId",
                label: "Student account",
                type: "select",
              }}
              value={studentId}
              onChange={setStudentId}
              options={data.students.map((s) => ({
                value: s.id,
                label: `${s.name} · ${s.email}`,
              }))}
            />
            <FieldInput
              field={{
                key: "password",
                label: "New password",
                type: "password",
              }}
              value={password}
              onChange={setPassword}
            />
            <p className="form-hint">
              Share the new password with the student privately. They can change
              it after signing in.
            </p>
          </>
        ) : (
          <div className="form-grid">
            {[
              { key: "name", label: "College name" },
              { key: "session", label: "Academic session" },
              { key: "phone", label: "College phone", required: false },
              { key: "address", label: "College address", required: false },
            ].map((f) => (
              <FieldInput
                key={f.key}
                field={f}
                value={form[f.key]}
                onChange={(v) => setForm({ ...form, [f.key]: v })}
              />
            ))}
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <div className="form-actions">
          <button className="btn primary" disabled={busy}>
            {busy
              ? "Saving…"
              : admin
                ? "Reset student password"
                : "Save settings"}
          </button>
        </div>
      </form>
    </section>
  );
}
export function PasswordView({
  notify,
  onChanged,
  firstLogin = false,
}: {
  notify: (s: string) => void;
  onChanged?: () => void;
  firstLogin?: boolean;
}) {
  const [currentPassword, setCurrent] = useState(""),
    [newPassword, setNew] = useState(""),
    [confirm, setConfirm] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (newPassword !== confirm)
        throw new Error("The new passwords do not match.");
      await api("/api/auth", {
        action: "password",
        currentPassword,
        newPassword,
      });
      setCurrent("");
      setNew("");
      setConfirm("");
      notify("Password changed. Other sessions have been signed out.");
      onChanged?.();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel padded narrow-panel">
      <h2>{firstLogin ? "Choose your password" : "Update your password"}</h2>
      <p className="muted">
        {firstLogin
          ? "Your temporary password has got you started. Enter it below, then choose a personal password with 12–128 characters."
          : "Use 12–128 characters and choose a password you have not used elsewhere. Your other sessions will be signed out."}
      </p>
      <form onSubmit={submit}>
        <FieldInput
          field={{
            key: "currentPassword",
            label: firstLogin ? "Temporary password" : "Current password",
            type: "password",
          }}
          value={currentPassword}
          onChange={setCurrent}
        />
        <FieldInput
          field={{
            key: "newPassword",
            label: firstLogin ? "Your new password" : "New password",
            type: "password",
            minLength: 12,
          }}
          value={newPassword}
          onChange={setNew}
        />
        <FieldInput
          field={{
            key: "confirm",
            label: firstLogin
              ? "Confirm your new password"
              : "Confirm new password",
            type: "password",
            minLength: 12,
          }}
          value={confirm}
          onChange={setConfirm}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button className="btn primary" disabled={busy}>
            {busy
              ? firstLogin
                ? "Saving…"
                : "Updating…"
              : firstLogin
                ? "Set password and continue"
                : "Update password"}
          </button>
        </div>
      </form>
    </section>
  );
}
export function Profile({ data }: { data: SchoolData; user: User }) {
  const student = data.students[0];
  return (
    <section className="panel padded">
      {student ? (
        <StudentDetails student={student} />
      ) : (
        <p>Your student registration has not been linked yet.</p>
      )}
      <p className="form-hint">
        Contact the college office to correct your profile details.
      </p>
    </section>
  );
}
