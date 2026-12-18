import { paymentNet } from "@/lib/utils";
("use client");
import type { SchoolData, User } from "@/lib/types";
import { rolePages } from "@/lib/access";
import { money, today } from "@/lib/utils";
import { Panel, Empty, Badge } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import { StatCard } from "@/components/dashboard/Overview";
import { useCollegeData } from "./useCollegeData";
export function CollegeDashboard({
  user,
  school,
  navigate,
}: {
  user: User;
  school: SchoolData;
  navigate: (page: string) => void;
}) {
  const { data, error, reload } = useCollegeData(),
    leadership = ["admin", "principal"].includes(user.role),
    librarian = user.role === "librarian";
  const records = (kind: string) =>
    school.records.filter((r) => r.kind === kind);
  const review = data?.requests.filter((r) => r.reviewActions.length) || [],
    loans = data?.loans.filter((l) => !l.returned_at) || [];
  const collections = school.payments
    .filter((p) => !p.voided)
    .reduce((n, p) => n + paymentNet(p), 0);
  const tasks = leadership
    ? [
        ["services", "Application review", "FileCheck"],
        ["programmes", "Programme setup", "GraduationCap"],
        ["cohorts", "Semester batches", "Layers"],
        ["reports", "Financial reports", "ChartColumn"],
        ["accounts", "Login approvals", "ShieldCheck"],
        ["account-entry", "Staff registration", "UserPlus"],
        ["timetable", "College timetable", "CalendarDays"],
      ]
    : librarian
      ? [
          ["library", "Issue / return books", "BookMarked"],
          ["books", "Manage catalogue", "Library"],
          ["services", "My applications", "FileCheck"],
          ["calendar", "College calendar", "CalendarDays"],
        ]
      : [
          ["exams", "Manage examinations", "FileText"],
          ["marks", "Record marks", "PencilLine"],
          ["results", "View results", "ChartColumn"],
          ["timetable", "Manage timetable", "CalendarDays"],
        ];
  const upcoming = records("events")
    .filter(
      (r) =>
        r.data.status !== "Cancelled" &&
        String(r.data.endDate || r.data.date) >= today(),
    )
    .sort((a, b) => String(a.data.date).localeCompare(String(b.data.date)));
  return (
    <>
      {error && (
        <p className="error">
          {error}
          <button className="text-button" onClick={reload}>
            Retry
          </button>
        </p>
      )}
      <div className="stats-grid">
        {librarian ? (
          <>
            <StatCard
              label="Catalogue titles"
              value={records("books").length}
              icon="Library"
              detail="Registered titles"
            />
            <StatCard
              label="Physical copies"
              value={records("books").reduce(
                (n, r) => n + Number(r.data.copies),
                0,
              )}
              icon="BookCopy"
              detail="Total inventory"
            />
            <StatCard
              label="Active loans"
              value={data ? loans.length : "—"}
              icon="BookMarked"
              detail="Books currently issued"
            />
            <StatCard
              label="Overdue loans"
              value={
                data ? loans.filter((l) => l.due_date < today()).length : "—"
              }
              icon="Clock"
              tone="orange"
              detail="Return date passed"
            />
          </>
        ) : (
          <>
            <StatCard
              label="Active students"
              value={
                school.students.filter((s) => s.status === "Active").length
              }
              icon="Users"
              detail="College student register"
            />
            <StatCard
              label="Active programmes"
              value={
                records("programmes").filter((r) => r.data.status === "Active")
                  .length
              }
              icon="GraduationCap"
              detail={`${records("cohorts").length} semester batches`}
            />
            <StatCard
              label={leadership ? "Fees collected" : "Examinations"}
              value={leadership ? money(collections) : records("exams").length}
              icon={leadership ? "Wallet" : "FileText"}
              detail={
                leadership
                  ? "Recorded receipts, all time"
                  : "College assessment records"
              }
            />
            <StatCard
              label="Awaiting your action"
              value={data ? review.length : "—"}
              icon="FileCheck"
              tone="orange"
              detail="Applications you may review"
            />
          </>
        )}
      </div>
      {leadership &&
        (!records("programmes").length || !records("cohorts").length) && (
          <div className="hint-box college-setup">
            <strong>Set up your college structure</strong>
            <p>
              Create programmes, semester batches and subjects, then assign them
              to academic departments. Existing student records are retained
              until you move them through semester progression.
            </p>
            <div className="row-actions">
              <button
                className="btn secondary"
                onClick={() => navigate("programmes")}
              >
                Programmes
              </button>
              <button
                className="btn secondary"
                onClick={() => navigate("cohorts")}
              >
                Semester batches
              </button>
              {leadership && (
                <button
                  className="btn secondary"
                  onClick={() => navigate("departments")}
                >
                  Departments
                </button>
              )}
            </div>
          </div>
        )}
      <Panel title="Your workspace" icon="LayoutDashboard">
        <div className="quick-grid">
          {tasks
            .filter(([page]) => rolePages[user.role].includes(page))
            .map(([page, label, icon]) => (
              <button
                className="quick-action teal"
                key={page}
                onClick={() => navigate(page)}
              >
                <Icon name={icon} size={24} />
                {label}
              </button>
            ))}
        </div>
      </Panel>
      <div className="two-columns">
        <Panel
          title="Application review desk"
          icon="FileCheck"
          action={
            <button
              className="text-button"
              onClick={() => navigate("services")}
            >
              Open applications
            </button>
          }
        >
          {review.length ? (
            <div className="college-list">
              {review.slice(0, 5).map((r) => (
                <button key={r.id} onClick={() => navigate("services")}>
                  <span>
                    <strong>{r.title}</strong>
                    <small>
                      {r.owner_name} · {r.type}
                    </small>
                  </span>
                  <Badge>{r.status}</Badge>
                </button>
              ))}
            </div>
          ) : (
            <Empty
              title={data ? "No pending actions" : "Loading applications…"}
              text="Applications within your review permissions appear here."
            />
          )}
        </Panel>
        <Panel
          title="College calendar"
          icon="CalendarDays"
          action={
            <button
              className="text-button"
              onClick={() => navigate("calendar")}
            >
              View calendar
            </button>
          }
        >
          {upcoming.length ? (
            <div className="college-list">
              {upcoming.slice(0, 5).map((r) => (
                <div key={r.id}>
                  <span>
                    <strong>{r.data.title}</strong>
                    <small>{r.data.venue}</small>
                  </span>
                  <Badge>{r.data.date}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <Empty
              title="No upcoming events"
              text="Add seminars, holidays, exams and campus events to the college calendar."
            />
          )}
        </Panel>
      </div>
      {leadership && (
        <Panel title="Recent college activity" icon="History">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Activity</th>
                  <th>Recorded by</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {data?.activity.slice(0, 12).map((a) => (
                  <tr key={a.id}>
                    <td>{a.action.replaceAll("-", " ")}</td>
                    <td>{a.actor_name}</td>
                    <td>{new Date(a.created_at).toLocaleString("en-IN")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data?.activity.length && (
            <Empty
              title="No workflow activity yet"
              text="Application decisions, grading, book circulation and allocations are recorded here."
            />
          )}
        </Panel>
      )}
    </>
  );
}
