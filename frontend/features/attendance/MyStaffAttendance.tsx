import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Empty, Panel } from "@/components/ui/Primitives";
import { api, csvDownload, niceDate } from "@/lib/utils";
import type { User } from "@/lib/types";
import {
  attendanceDay,
  attendanceTime,
  attendanceDuration,
  canMarkOwnAttendance,
  type MyStaffAttendanceData,
} from "@/lib/staff-attendance";
import { useAttendanceData } from "./useAttendanceData";
import { AttendanceFeedback, AttendanceStatus } from "./AttendanceParts";

export function MyStaffAttendance({ user }: { user: User }) {
  if (!canMarkOwnAttendance(user.role))
    return (
      <Empty
        title="Staff access only"
        text="Use My attendance in your student portal to see your class attendance."
      />
    );
  return <PersonalAttendance user={user} />;
}
function PersonalAttendance({ user }: { user: User }) {
  const [month, setMonth] = useState("");
  const { data, error, loading, reload } =
    useAttendanceData<MyStaffAttendanceData>(
      "/api/staff-attendance" +
        (month ? "?month=" + encodeURIComponent(month) : ""),
    );
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [actionError, setActionError] = useState("");
  const submitting = useRef(false);
  async function mark(action: "check-in" | "check-out") {
    if (submitting.current || !data || loading) return;
    submitting.current = true;
    setBusy(true);
    setNotice("");
    setActionError("");
    try {
      await api<MyStaffAttendanceData>("/api/staff-attendance", {
        action,
        expectedDate: data.today,
      });
      setNotice(
        action === "check-in"
          ? "Your check-in has been recorded."
          : "Your check-out has been recorded.",
      );
      await reload();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Unable to record attendance.",
      );
      await reload();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const current = data?.todayEntry || null;
  const entries = data?.entries || [];
  const completed = entries.filter((row) => row.checkedOutAt).length;
  function download() {
    if (!data) return;
    csvDownload(
      "my-attendance-" + data.month,
      data.entries.map((row) => ({
        Date: row.date,
        "Check-in (IST)": attendanceTime(row.checkedInAt),
        "Check-out (IST)": attendanceTime(row.checkedOutAt),
        Duration: attendanceDuration(row),
        Status: row.checkedOutAt ? "Checked out" : "Checked in",
      })),
    );
  }
  return (
    <div className="staff-attendance-page">
      <div className="staff-attendance-intro">
        <div>
          <p className="eyebrow">YOUR DAILY REGISTER</p>
          <h2>My college attendance</h2>
          <p>Record your arrival at college and check out when you leave.</p>
        </div>
        <button
          className="btn secondary"
          disabled={loading || busy}
          onClick={() => {
            setActionError("");
            void reload();
          }}
        >
          <Icon name="RefreshCw" size={16} /> Refresh attendance
        </button>
      </div>
      <div className="staff-attendance-privacy">
        <Icon
          name={user.role === "principal" ? "LockKeyhole" : "ShieldCheck"}
          size={19}
        />
        <p>
          {user.role === "principal"
            ? "Private to you. Your attendance is excluded from staff reports and cannot be viewed by any other portal account."
            : "You can see only your own attendance. The Principal can review staff attendance; students and other staff cannot view it."}
        </p>
      </div>
      <AttendanceFeedback error={actionError || error} loading={loading} />
      {notice && (
        <p className="staff-attendance-notice" role="status">
          <Icon name="CheckCircle2" size={18} />
          {notice}
        </p>
      )}
      {data && (
        <>
          <section
            className="staff-attendance-today"
            aria-labelledby="staff-today-title"
            aria-busy={busy}
          >
            <div className="staff-attendance-date">
              <span className="staff-attendance-symbol">
                <Icon name="CalendarCheck" size={26} />
              </span>
              <div>
                <span className="staff-attendance-overline">
                  TODAY · INDIA STANDARD TIME
                </span>
                <h3 id="staff-today-title">{niceDate(data.today)}</h3>
                <p>{user.name}</p>
              </div>
              <AttendanceStatus entry={current} />
            </div>
            <dl className="staff-attendance-times">
              <div>
                <dt>Check-in</dt>
                <dd>{attendanceTime(current?.checkedInAt || null)}</dd>
              </div>
              <div>
                <dt>Check-out</dt>
                <dd>{attendanceTime(current?.checkedOutAt || null)}</dd>
              </div>
              <div>
                <dt>Recorded duration</dt>
                <dd>{current ? attendanceDuration(current) : "—"}</dd>
              </div>
            </dl>
            <div className="staff-attendance-today-actions">
              {current?.checkedOutAt ? (
                <p>
                  <Icon name="CheckCheck" size={18} /> Your attendance for today
                  is complete.
                </p>
              ) : (
                <button
                  className="btn primary"
                  disabled={busy || loading}
                  onClick={() => void mark(current ? "check-out" : "check-in")}
                >
                  <Icon
                    name={busy ? "LoaderCircle" : current ? "LogOut" : "Check"}
                    className={busy ? "spin" : ""}
                    size={18}
                  />
                  {busy
                    ? "Recording…"
                    : current
                      ? "Check out for today"
                      : "Check in for today"}
                </button>
              )}
              <span>
                One entry per day. Times are recorded by the college server.
              </span>
            </div>
          </section>
        </>
      )}
      <Panel
        title="My attendance history"
        icon="History"
        action={
          <button
            className="btn secondary small"
            disabled={!entries.length || loading || busy}
            onClick={download}
          >
            <Icon name="Download" size={15} /> Export my history
          </button>
        }
      >
        <div className="staff-attendance-filters">
          <label className="field">
            <span>History month</span>
            <input
              type="month"
              aria-label="History month"
              value={month || data?.month || attendanceDay().slice(0, 7)}
              min="2000-01"
              max={(data?.today || attendanceDay()).slice(0, 7)}
              disabled={busy}
              onChange={(event) => {
                if (event.target.value) setMonth(event.target.value);
              }}
            />
          </label>
          <button
            className="btn secondary small"
            disabled={busy}
            onClick={() => setMonth("")}
          >
            This month
          </button>
          {data && (
            <p className="staff-attendance-summary">
              <strong>{entries.length}</strong> days recorded <span>·</span>{" "}
              <strong>{completed}</strong> checked out
            </p>
          )}
        </div>
        {entries.length ? (
          <div
            className="table-scroll"
            tabIndex={0}
            aria-label="My attendance history table"
          >
            <table className="staff-attendance-table">
              <caption className="staff-attendance-caption">
                Your recorded attendance for {data?.month}. All times in IST.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Check-in · IST</th>
                  <th scope="col">Check-out · IST</th>
                  <th scope="col">Duration</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{niceDate(row.date)}</th>
                    <td>{attendanceTime(row.checkedInAt)}</td>
                    <td>{attendanceTime(row.checkedOutAt)}</td>
                    <td>{attendanceDuration(row)}</td>
                    <td>
                      <AttendanceStatus entry={row} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : data ? (
          <Empty
            title="No attendance recorded this month"
            text="Your daily check-ins will appear here. Missing days are not automatically marked absent."
            icon="CalendarDays"
          />
        ) : null}
        <p className="staff-attendance-footnote">
          Check-out is available until midnight IST on the same day. A missed
          check-out stays unrecorded. Recorded times cannot be edited from the
          portal.
        </p>
      </Panel>
    </div>
  );
}
