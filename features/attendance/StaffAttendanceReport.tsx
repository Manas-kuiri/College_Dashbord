import { useState } from "react";
import type { User } from "@/lib/types";
import { roleLabels } from "@/lib/access";
import { csvDownload, niceDate } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import { Empty, Panel } from "@/components/ui/Primitives";
import {
  attendanceDay,
  attendanceDuration,
  attendanceTime,
  canReadStaffReport,
  type StaffAttendanceReportData,
} from "@/lib/staff-attendance";
import { AttendanceFeedback, AttendanceStatus } from "./AttendanceParts";
import { useAttendanceData } from "./useAttendanceData";

export function StaffAttendanceReport({ user }: { user: User }) {
  if (!canReadStaffReport(user.role))
    return (
      <Empty
        title="Principal access only"
        text="Staff attendance reports are available only in the Principal's login."
      />
    );
  return <PrincipalReport />;
}
function PrincipalReport() {
  const [date, setDate] = useState(""),
    [department, setDepartment] = useState(""),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("");
  const { data, error, loading, reload } =
    useAttendanceData<StaffAttendanceReportData>(
      "/api/staff-attendance/report" +
        (date ? "?date=" + encodeURIComponent(date) : ""),
    );
  const departments = [
    ...new Map(
      (data?.rows || []).map((row) => [
        row.departmentId || "unassigned",
        row.departmentName || "College office / unassigned",
      ]),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const rows = (data?.rows || []).filter(
    (row) =>
      (!department || (row.departmentId || "unassigned") === department) &&
      (!search ||
        `${row.name} ${roleLabels[row.role]} ${row.departmentName}`
          .toLowerCase()
          .includes(search.toLowerCase().trim())) &&
      (!status || (status === "recorded" ? !!row.attendance : !row.attendance)),
  );
  const marked = rows.filter((row) => row.attendance).length,
    completed = rows.filter((row) => row.attendance?.checkedOutAt).length;
  function download() {
    if (!data) return;
    csvDownload(
      "staff-attendance-" + data.date,
      rows.map((row) => ({
        Date: data.date,
        Name: row.name,
        Role: roleLabels[row.role],
        Department: row.departmentName || "Unassigned",
        "Account status": row.accountStatus,
        "Check-in (IST)": attendanceTime(row.attendance?.checkedInAt || null),
        "Check-out (IST)": attendanceTime(row.attendance?.checkedOutAt || null),
        Duration: row.attendance ? attendanceDuration(row.attendance) : "—",
        Status: row.attendance
          ? row.attendance.checkedOutAt
            ? "Checked out"
            : "Checked in"
          : "Not marked",
      })),
    );
  }
  return (
    <div className="staff-attendance-page">
      <div className="staff-attendance-intro">
        <div>
          <p className="eyebrow">PRINCIPAL'S OFFICE</p>
          <h2>Staff attendance report</h2>
          <p>
            Review daily attendance across teaching departments and college
            offices.
          </p>
        </div>
        <button
          className="btn secondary"
          disabled={loading}
          onClick={() => void reload()}
        >
          <Icon name="RefreshCw" size={16} />
          Refresh report
        </button>
      </div>
      <div className="staff-attendance-privacy">
        <Icon name="LockKeyhole" size={19} />
        <p>
          Only the Principal can open this report. Principal accounts and
          private Principal attendance are excluded, including from downloads.
        </p>
      </div>
      <div className="staff-attendance-filters panel">
        <label className="field">
          <span>Report date</span>
          <input
            type="date"
            aria-label="Report date"
            min="2000-01-01"
            max={data?.today || attendanceDay()}
            value={date || data?.date || attendanceDay()}
            onChange={(event) => {
              if (event.target.value) setDate(event.target.value);
            }}
          />
        </label>
        <button className="btn secondary small" onClick={() => setDate("")}>
          Today
        </button>
        <label className="field">
          <span>Department / office</span>
          <select
            aria-label="Department / office"
            value={department}
            onChange={(event) => setDepartment(event.target.value)}
          >
            <option value="">All departments & offices</option>
            {departments.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Attendance status</span>
          <select
            aria-label="Attendance status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All staff</option>
            <option value="recorded">Attendance recorded</option>
            <option value="unmarked">Not marked</option>
          </select>
        </label>
        <label className="field staff-attendance-search">
          <span>Find staff</span>
          <input
            type="search"
            aria-label="Find staff"
            placeholder="Name, role or department"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>
      <AttendanceFeedback error={error} loading={loading} />
      {data && (
        <>
          <div
            className="staff-attendance-stats"
            aria-label="Summary of filtered staff"
          >
            <div>
              <span>Staff in view</span>
              <strong>{rows.length}</strong>
            </div>
            <div>
              <span>Attendance recorded</span>
              <strong>{marked}</strong>
            </div>
            <div>
              <span>Checked out</span>
              <strong>{completed}</strong>
            </div>
            <div>
              <span>Not marked</span>
              <strong>{rows.length - marked}</strong>
            </div>
          </div>
          <Panel
            title={"Daily register · " + niceDate(data.date)}
            icon="ClipboardList"
            action={
              <button
                className="btn secondary small"
                disabled={!rows.length || loading}
                onClick={download}
              >
                <Icon name="Download" size={15} />
                Export filtered report
              </button>
            }
          >
            {rows.length ? (
              <div
                className="table-scroll"
                tabIndex={0}
                aria-label="Staff attendance report table"
              >
                <table className="staff-attendance-table">
                  <caption className="staff-attendance-caption">
                    Staff attendance for {data.date}. All times in IST.
                    Principal attendance is excluded.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Staff member</th>
                      <th scope="col">Department / office</th>
                      <th scope="col">Check-in · IST</th>
                      <th scope="col">Check-out · IST</th>
                      <th scope="col">Duration</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.userId}>
                        <th scope="row">
                          <strong>{row.name}</strong>
                          <small>
                            {roleLabels[row.role]}
                            {row.accountStatus !== "approved"
                              ? ` · ${row.accountStatus}`
                              : ""}
                          </small>
                        </th>
                        <td>
                          {row.departmentName || "College office / unassigned"}
                        </td>
                        <td>
                          {attendanceTime(row.attendance?.checkedInAt || null)}
                        </td>
                        <td>
                          {attendanceTime(row.attendance?.checkedOutAt || null)}
                        </td>
                        <td>
                          {row.attendance
                            ? attendanceDuration(row.attendance)
                            : "—"}
                        </td>
                        <td>
                          <AttendanceStatus entry={row.attendance} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                title="No staff match this view"
                text="Try a different date, department, status or search. Principal accounts are not listed."
                icon="Users"
              />
            )}
            <p className="staff-attendance-footnote">
              “Not marked” means no check-in was submitted; it does not mean
              absent. This is a self-reported register. Recorded days remain
              visible when a staff account is suspended.
            </p>
          </Panel>
        </>
      )}
    </div>
  );
}
