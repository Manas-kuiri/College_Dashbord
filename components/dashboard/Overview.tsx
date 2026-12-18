import { paymentNet } from "@/lib/utils";
("use client");
import type { SchoolData, User } from "@/lib/types";
import { Icon } from "@/components/ui/Icon";
import { Badge, Empty, Panel } from "@/components/ui/Primitives";
import { money, niceDate, today } from "@/lib/utils";
export function StatCard({
  label,
  value,
  detail,
  icon,
  tone = "teal",
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: string;
  tone?: string;
}) {
  return (
    <div className={"stat-card " + tone}>
      <span className="stat-icon">
        <Icon name={icon} size={28} />
      </span>
      <div>
        <span className="stat-label">{label}</span>
        <strong
          className={
            "stat-value" + (String(value).length > 14 ? " stat-value-text" : "")
          }
        >
          {value}
        </strong>
        <span className="stat-detail">{detail}</span>
      </div>
      <span className="stat-accent" />
    </div>
  );
}
export function MonthlyChart({ data }: { data: SchoolData }) {
  const year = new Date().getFullYear(),
    months = Array.from({ length: 12 }, (_, i) => ({
      label: new Date(year, i).toLocaleDateString("en", { month: "short" }),
      amount: data.payments
        .filter(
          (p) =>
            !p.voided &&
            p.date.startsWith(`${year}-${String(i + 1).padStart(2, "0")}`),
        )
        .reduce((n, p) => n + paymentNet(p), 0),
    }));
  const max = Math.max(...months.map((m) => m.amount), 10000);
  return (
    <div className="monthly-chart">
      <div className="chart-legend">
        <span>
          <i /> Fee collection
        </span>
        <span>{year}</span>
      </div>
      <div className="chart-plot">
        <div className="chart-scale">
          {[1, 0.75, 0.5, 0.25, 0].map((n) => (
            <span key={n}>{money(max * n)}</span>
          ))}
        </div>
        <div className="chart-columns">
          {months.map((m, i) => (
            <div className="chart-column" key={m.label}>
              <div className="bar-track">
                <div
                  className={
                    "chart-bar " +
                    (i === new Date().getMonth() ? "current" : "")
                  }
                  style={{ height: `${(m.amount / max) * 100}%` }}
                  title={`${m.label}: ${money(m.amount)}`}
                />
              </div>
              <span>{m.label}</span>
            </div>
          ))}
        </div>
      </div>
      {!data.payments.some((p) => !p.voided) && (
        <div className="chart-empty-label">
          Your first collection will appear here
        </div>
      )}
    </div>
  );
}
export function Overview({
  data,
  user,
  navigate,
  collect,
  exportData,
}: {
  data: SchoolData;
  user: User;
  navigate: (p: string) => void;
  collect: (id?: string) => void;
  exportData: () => void;
}) {
  const admin = ["admin", "principal"].includes(user.role),
    active = data.students.filter((s) => s.status === "Active"),
    payments = data.payments.filter((p) => !p.voided),
    total = payments.reduce((s, p) => s + paymentNet(p), 0),
    due = data.students.reduce((s, p) => s + p.total_fee - p.paid, 0),
    expense = data.records
      .filter((r) => ["expenses", "salaries"].includes(r.kind))
      .reduce((s, r) => s + Math.round(Number(r.data.amount) * 100), 0),
    notices = data.records.filter(
      (r) => r.kind === "notices" && (r.data.audience !== "Staff" || admin),
    );
  const grouped = Object.entries(
    active.reduce(
      (a, s) => ({ ...a, [s.class_name]: (a[s.class_name] || 0) + 1 }),
      {} as Record<string, number>,
    ),
  );
  const attendance = data.attendance,
    percentage = attendance.length
      ? Math.round(
          (attendance.filter((a) => ["Present", "Late"].includes(a.status))
            .length /
            attendance.length) *
            100,
        )
      : null;
  const actions = admin
    ? [
        ...(user.role === "principal"
          ? [["account-entry", "Staff registration", "UserPlus", "teal"]]
          : []),
        ["collect", "Quick collect", "Zap", "green"],
        ["attendance", "Attendance", "CalendarCheck", "teal"],
        ["fees", "Fee structure", "ListChecks", "orange"],
        ["expenses", "Add expense", "Receipt", "orange"],
        ["reports", "Reports", "ChartColumn", "purple"],
        ["notices", "Post notice", "Bell", "red"],
        ["export", "Export data", "Download", "teal"],
      ]
    : [
        ["payments", "My fees", "Wallet", "green"],
        ["attendance-report", "Attendance", "CalendarCheck", "teal"],
        ["daily-progress", "Daily progress", "TrendingUp", "teal"],
        ["calendar", "College calendar", "CalendarDays", "orange"],
        ["events", "Events & functions", "PartyPopper", "purple"],
        ["results", "My results", "ChartColumn", "purple"],
        ["schedule", "Exam schedule", "CalendarDays", "orange"],
      ];
  return (
    <>
      <div className="stats-grid">
        {admin ? (
          <>
            <StatCard
              label="Active students"
              value={active.length}
              detail={`${data.students.filter((s) => s.created_at.startsWith(today().slice(0, 7))).length} admitted this month`}
              icon="Users"
            />
            <StatCard
              label="Total collected"
              value={money(total)}
              detail={`Today: ${money(payments.filter((p) => p.date === today()).reduce((n, p) => n + paymentNet(p), 0))}`}
              icon="IndianRupee"
              tone="green"
            />
            <StatCard
              label="Pending fees"
              value={money(due)}
              detail={due ? "Awaiting collection" : "All fees up to date"}
              icon="TriangleAlert"
              tone="red"
            />
            <StatCard
              label="Total expenses"
              value={money(expense)}
              detail="All time · including payroll"
              icon="Receipt"
              tone="orange"
            />
          </>
        ) : (
          <>
            <StatCard
              label="My semester batch"
              value={data.students[0]?.class_name || "—"}
              detail={data.students[0]?.roll || "Student account"}
              icon="GraduationCap"
            />
            <StatCard
              label="Fees paid"
              value={money(total)}
              detail={`${payments.length} payments recorded`}
              icon="IndianRupee"
              tone="green"
            />
            <StatCard
              label="Fees due"
              value={money(due)}
              detail={
                due
                  ? "Please contact the college office"
                  : "All fees up to date"
              }
              icon="Wallet"
              tone="orange"
            />
            <StatCard
              label="Attendance"
              value={percentage == null ? "—" : percentage + "%"}
              detail={`${attendance.length} days recorded`}
              icon="CalendarCheck"
              tone="purple"
            />
          </>
        )}
      </div>
      {admin && (
        <div className="two-columns chart-row">
          <Panel title="Monthly fee collection" icon="TrendingUp">
            <MonthlyChart data={data} />
          </Panel>
          <Panel
            title="Students by semester batch"
            icon="ChartColumn"
            action={<Badge kind="neutral">{active.length} total</Badge>}
          >
            <div className="class-chart">
              {grouped.length ? (
                grouped.map(([name, n], i) => (
                  <div className="class-bar-group" key={name}>
                    <div>
                      <span>
                        <i className={"class-dot dot-" + (i % 3)} />
                        {name}
                      </span>
                      <strong>
                        {n} <small>student{n !== 1 ? "s" : ""}</small>
                      </strong>
                    </div>
                    <div className="class-bar-track">
                      <span
                        style={{
                          width: `${(n / Math.max(active.length, 1)) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <Empty
                  title="No active students"
                  text="New admissions will appear here."
                  icon="Users"
                />
              )}
              {grouped.length > 0 && (
                <p className="chart-note">
                  Enrolment across {grouped.length} batch
                  {grouped.length !== 1 ? "es" : ""}
                </p>
              )}
            </div>
          </Panel>
        </div>
      )}
      <Panel title="Quick actions" icon="Zap" className="quick-panel">
        <div className="quick-grid">
          {actions.map(([id, label, icon, tone]) => (
            <button
              key={id}
              className={"quick-action " + tone}
              onClick={() =>
                id === "collect"
                  ? collect()
                  : id === "export"
                    ? exportData()
                    : navigate(id)
              }
            >
              <span>
                <Icon name={icon} size={25} />
              </span>
              {label}
            </button>
          ))}
        </div>
      </Panel>
      <div className="two-columns lower-row">
        {admin ? (
          <Panel
            title="Top fee defaulters"
            icon="TriangleAlert"
            action={
              <button
                className="text-button"
                onClick={() => navigate("students")}
              >
                View all <Icon name="ChevronRight" size={14} />
              </button>
            }
          >
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Semester batch</th>
                    <th>Due</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.students
                    .filter((s) => s.total_fee > s.paid)
                    .sort(
                      (a, b) => b.total_fee - b.paid - (a.total_fee - a.paid),
                    )
                    .slice(0, 5)
                    .map((s) => (
                      <tr key={s.id}>
                        <td>
                          <strong>{s.name}</strong>
                          <small>{s.roll}</small>
                        </td>
                        <td>{s.class_name}</td>
                        <td className="due">{money(s.total_fee - s.paid)}</td>
                        <td>
                          <button
                            className="btn tiny"
                            onClick={() => collect(s.id)}
                          >
                            <Icon name="Zap" size={14} /> Collect
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!due && (
              <Empty
                title="All caught up"
                text="There are no outstanding fees."
                icon="CheckCircle2"
              />
            )}
          </Panel>
        ) : (
          <Panel
            title="Upcoming exams"
            icon="CalendarDays"
            action={
              <button
                className="text-button"
                onClick={() => navigate("schedule")}
              >
                View schedule
              </button>
            }
          >
            <div className="event-list">
              {data.records
                .filter(
                  (r) => r.kind === "exams" && String(r.data.date) >= today(),
                )
                .slice(0, 3)
                .map((r) => (
                  <div className="event" key={r.id}>
                    <span className="event-date">
                      {String(r.data.date).slice(8)}
                      <small>
                        {new Date(String(r.data.date)).toLocaleDateString(
                          "en",
                          { month: "short" },
                        )}
                      </small>
                    </span>
                    <div>
                      <strong>{r.data.name}</strong>
                      <small>
                        {r.data.subject} · {r.data.className}
                      </small>
                    </div>
                  </div>
                ))}
              {!data.records.some(
                (r) => r.kind === "exams" && String(r.data.date) >= today(),
              ) && (
                <Empty
                  title="No upcoming exams"
                  text="Your upcoming assessments will appear here."
                />
              )}
            </div>
          </Panel>
        )}
        <Panel
          title="Recent payments"
          icon="History"
          action={
            <button
              className="text-button"
              onClick={() => navigate("payments")}
            >
              View all <Icon name="ChevronRight" size={14} />
            </button>
          }
        >
          {payments.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{admin ? "Student" : "Receipt"}</th>
                    <th>Date</th>
                    <th className="align-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.slice(0, 5).map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong>{admin ? p.student_name : p.id}</strong>
                        <small>{p.method}</small>
                      </td>
                      <td>{niceDate(p.date)}</td>
                      <td className="paid align-right strong">
                        {money(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title="No recent payments"
              text="Your latest fee collections will appear here."
              icon="Wallet"
            />
          )}
        </Panel>
      </div>
      <Panel
        title="Latest notices"
        icon="Bell"
        action={
          <button className="text-button" onClick={() => navigate("notices")}>
            {admin ? "Manage notices" : "View all"}{" "}
            <Icon name="ChevronRight" size={14} />
          </button>
        }
      >
        {notices.length ? (
          <div className="notice-list">
            {notices.slice(0, 3).map((n) => (
              <article key={n.id}>
                <span className="notice-symbol">
                  <Icon name="Bell" size={19} />
                </span>
                <div>
                  <h3>{n.data.title}</h3>
                  <p>{n.data.body}</p>
                  <div className="notice-meta">
                    <Badge kind="neutral">{n.data.audience}</Badge>
                    <span>{niceDate(String(n.data.date))}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title="No announcements yet"
            text="College notices will appear here."
            icon="Bell"
          />
        )}
      </Panel>
    </>
  );
}
