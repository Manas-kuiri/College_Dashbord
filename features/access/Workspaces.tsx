import { paymentNet } from "@/lib/utils";
("use client");
import { MyStaffRegistration } from "@/features/staff/StaffDetails";
import { useEffect, useState } from "react";
import type { SchoolData, User } from "@/lib/types";
import { accessDescriptions, academicRoles, roleLabels } from "@/lib/access";
import { api, money, niceDate, today } from "@/lib/utils";
import { Badge, Empty, Panel } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import { StatCard } from "@/components/dashboard/Overview";
export function ApprovalSummary({
  navigate,
}: {
  navigate: (p: string) => void;
}) {
  const [pending, setPending] = useState<number | null>(null);
  useEffect(() => {
    api("/api/accounts")
      .then((d) =>
        setPending(
          d.accounts.filter((a: any) => a.status === "pending").length,
        ),
      )
      .catch(() => setPending(null));
  }, []);
  return (
    <div className="approval-banner">
      <div>
        <Icon name="ShieldCheck" />
        <div>
          <strong>
            {pending == null
              ? "Manage college access"
              : `${pending} account${pending === 1 ? "" : "s"} awaiting approval`}
          </strong>
          <p>
            Review staff and student accounts, departments and teaching
            assignments.
          </p>
        </div>
      </div>
      <button className="btn secondary" onClick={() => navigate("accounts")}>
        Review accounts
      </button>
    </div>
  );
}
export function RoleDashboard({
  user,
  data,
  navigate,
}: {
  user: User;
  data: SchoolData;
  navigate: (p: string) => void;
}) {
  const academic = academicRoles.includes(user.role),
    payments = data.payments.filter((p) => !p.voided),
    income = payments.reduce((n, p) => n + paymentNet(p), 0),
    expenses = data.records
      .filter((r) => ["expenses", "salaries"].includes(r.kind))
      .reduce((n, r) => n + Number(r.data.amount) * 100, 0),
    notices = data.records.filter((r) => r.kind === "notices"),
    exams = data.records.filter(
      (r) => r.kind === "exams" && String(r.data.date) >= today(),
    );
  const actions = academic
    ? [
        ["attendance", "Mark attendance", "CalendarCheck"],
        ["daily-progress", "Daily progress", "TrendingUp"],
        ["calendar", "College calendar", "CalendarDays"],
        ["marks", "Enter marks", "PencilLine"],
        ["results", "View results", "ChartColumn"],
        ["schedule", "Exam schedule", "CalendarDays"],
      ]
    : user.role === "clerk"
      ? [
          ["admission", "New admission", "UserPlus"],
          ["collect", "Collect fees", "Wallet"],
          ["enquiries", "Enquiries", "ClipboardList"],
          ["reminders", "Fee reminders", "MessageCircle"],
        ]
      : [
          ["collect", "Collect fees", "Wallet"],
          ["expenses", "Expenses", "Receipt"],
          ["salaries", "Record payroll", "BadgeIndianRupee"],
          ["reports", "Financial reports", "ChartColumn"],
        ];
  return (
    <>
      <div className="assignment-banner">
        <Icon name="ShieldCheck" />
        <div>
          <strong>{user.departmentName || "College office"}</strong>
          <p>{accessDescriptions[user.role]}</p>
          {academic && (
            <p>
              <b>Semester batches:</b>{" "}
              {user.assignedClasses.join(", ") || "None assigned"}
              <br />
              <b>Subjects:</b>{" "}
              {user.assignedSubjects.join(", ") || "None assigned"}
            </p>
          )}
        </div>
      </div>
      <div className="stats-grid">
        {academic ? (
          <>
            <StatCard
              label="Students in scope"
              value={data.students.length}
              detail={`${user.assignedClasses.length} assigned batches`}
              icon="Users"
            />
            <StatCard
              label="Upcoming exams"
              value={exams.length}
              detail="Within your subject assignment"
              icon="CalendarDays"
              tone="orange"
            />
            <StatCard
              label="Recorded results"
              value={data.records.filter((r) => r.kind === "marks").length}
              detail="Results you can access"
              icon="ChartColumn"
              tone="purple"
            />
            <StatCard
              label={
                user.role === "hod"
                  ? "Department members"
                  : "Attendance entries"
              }
              value={
                user.role === "hod"
                  ? data.team?.length || 0
                  : data.attendance.length
              }
              detail={
                user.role === "hod"
                  ? "Approved teaching team"
                  : "Across your assigned batches"
              }
              icon={user.role === "hod" ? "Contact" : "CalendarCheck"}
              tone="green"
            />
          </>
        ) : (
          <>
            <StatCard
              label="Fees collected"
              value={money(income)}
              detail="Recorded payments · all time"
              icon="IndianRupee"
              tone="green"
            />
            <StatCard
              label="Outstanding fees"
              value={money(
                data.students.reduce((n, s) => n + s.total_fee - s.paid, 0),
              )}
              detail="Across school accounts"
              icon="Wallet"
              tone="orange"
            />
            <StatCard
              label={
                user.role === "clerk" ? "Active students" : "Expenses & payroll"
              }
              value={
                user.role === "clerk"
                  ? data.students.filter((s) => s.status === "Active").length
                  : money(expenses)
              }
              detail={
                user.role === "clerk" ? "School admission records" : "All time"
              }
              icon={user.role === "clerk" ? "Users" : "Receipt"}
            />
            <StatCard
              label={
                user.role === "clerk" ? "Admission enquiries" : "Net income"
              }
              value={
                user.role === "clerk"
                  ? data.records.filter((r) => r.kind === "enquiries").length
                  : money(income - expenses)
              }
              detail={
                user.role === "clerk"
                  ? "Recorded enquiries"
                  : "Collection minus expenses"
              }
              icon="FileChartColumn"
              tone="purple"
            />
          </>
        )}
      </div>
      <Panel title="Your daily tasks" icon="Zap">
        <div className="quick-grid">
          {actions.map(([id, label, icon]) => (
            <button
              key={id}
              className="quick-action teal"
              onClick={() => navigate(id)}
            >
              <Icon name={icon} size={23} />
              {label}
            </button>
          ))}
        </div>
      </Panel>
      <div className="two-columns">
        <Panel
          title={academic ? "Upcoming assessments" : "Recent collections"}
          icon={academic ? "CalendarDays" : "History"}
        >
          {academic ? (
            exams.length ? (
              <div className="event-list">
                {exams.slice(0, 5).map((e) => (
                  <div className="event" key={e.id}>
                    <span className="event-date">
                      {String(e.data.date).slice(8)}
                      <small>
                        {new Date(String(e.data.date)).toLocaleDateString(
                          "en",
                          { month: "short" },
                        )}
                      </small>
                    </span>
                    <div>
                      <strong>{e.data.name}</strong>
                      <small>
                        {e.data.className} · {e.data.subject}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty
                title="No upcoming exams"
                text="Assessments in your assigned batches and subjects appear here."
              />
            )
          ) : payments.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Date</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.slice(0, 5).map((p) => (
                    <tr key={p.id}>
                      <td>{p.student_name}</td>
                      <td>{niceDate(p.date)}</td>
                      <td className="paid">{money(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title="No collections yet"
              text="Recorded payments will appear here."
            />
          )}
        </Panel>
        <Panel
          title="College notices"
          icon="Bell"
          action={
            <button className="text-button" onClick={() => navigate("notices")}>
              View all
            </button>
          }
        >
          {notices.length ? (
            <div className="notice-list">
              {notices.slice(0, 3).map((n) => (
                <article key={n.id}>
                  <span className="notice-symbol">
                    <Icon name="Bell" size={18} />
                  </span>
                  <div>
                    <h3>{n.data.title}</h3>
                    <p>{n.data.body}</p>
                    <div className="notice-meta">
                      {n.data.date} · {n.data.audience}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty
              title="No notices"
              text="School announcements will appear here."
            />
          )}
        </Panel>
      </div>
    </>
  );
}
export function AcademicRoster({
  data,
  team = false,
}: {
  data: SchoolData;
  team?: boolean;
}) {
  return (
    <>
      <div className="page-intro">
        <p>
          {team
            ? "Approved teachers and HODs in your department."
            : "Student records for your assigned batches. Contact the college office for admission or profile changes."}
        </p>
      </div>
      <section className="panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {(team
                  ? ["Name", "Email", "Role"]
                  : ["Student", "Admission number", "Batch", "Status"]
                ).map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {team
                ? data.team?.map((u) => (
                    <tr key={u.id}>
                      <td className="strong">{u.name}</td>
                      <td>{u.email}</td>
                      <td>{roleLabels[u.role]}</td>
                    </tr>
                  ))
                : data.students.map((s) => (
                    <tr key={s.id}>
                      <td className="strong">{s.name}</td>
                      <td>{s.roll}</td>
                      <td>{s.class_name}</td>
                      <td>
                        <Badge>{s.status}</Badge>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {(team ? !data.team?.length : !data.students.length) && (
          <Empty
            title="No records in your assignment"
            text="Ask your Principal or Super Administrator to review your department and semester batch assignments."
          />
        )}
      </section>
    </>
  );
}
export function StaffProfile({ user }: { user: User }) {
  return (
    <>
      <section className="panel padded narrow-panel">
        <div className="profile-hero">
          <span className="avatar big">{user.name[0]}</span>
          <h2>{user.name}</h2>
          <Badge>{roleLabels[user.role]}</Badge>
        </div>
        <dl className="profile-details">
          {Object.entries({
            Email: user.email,
            Phone: user.phone || "Not supplied",
            Department: user.departmentName || "College administration",
            "Account status": user.status,
            ...(academicRoles.includes(user.role)
              ? {
                  Batches: user.assignedClasses.join(", "),
                  Subjects: user.assignedSubjects.join(", "),
                }
              : {}),
          }).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="hint-box">{accessDescriptions[user.role]}</div>
        <p className="form-hint">
          Contact the Principal to change your role or teaching assignment. The
          College Office can help with registration queries.
        </p>
      </section>
      <MyStaffRegistration />
    </>
  );
}
