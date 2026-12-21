import { useState } from "react";
import { Empty, Panel } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import {
  calendarDays,
  canManageEvent,
  eventCategories,
  eventOnDay,
  shiftMonth,
} from "@/lib/campus";
import { niceDate, today } from "@/lib/utils";
import type { SchoolRecord } from "@/lib/types";
import { CalendarEntryForm, type CampusProps } from "./CalendarEntryForm";
import { EventCard } from "./EventCard";

export function CollegeCalendar(props: CampusProps) {
  const currentDay = today();
  const [month, setMonth] = useState(currentDay.slice(0, 7)),
    [selected, setSelected] = useState(currentDay);
  const [category, setCategory] = useState(""),
    [scope, setScope] = useState(""),
    [showCancelled, setShowCancelled] = useState(false);
  const [editor, setEditor] = useState<SchoolRecord | "new" | "holiday" | null>(
    null,
  );
  const records = props.data.records.filter(
    (record) =>
      record.kind === "events" &&
      (!category || record.data.category === category) &&
      (!scope ||
        (scope === "college"
          ? !record.data.departmentId
          : record.data.departmentId === scope)) &&
      (showCancelled || record.data.status !== "Cancelled"),
  );
  const selectedEvents = records.filter((record) =>
    eventOnDay(record, selected),
  );
  function goToMonth(value: string) {
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) ||
      value < "1900-01" ||
      value > "2100-12"
    )
      return;
    setMonth(value);
    setSelected(value === currentDay.slice(0, 7) ? currentDay : value + "-01");
  }
  return (
    <div className="campus-stack">
      <div className="campus-page-intro">
        <div>
          <p className="eyebrow">YOUR CAMPUS, DAY BY DAY</p>
          <h2>College calendar</h2>
          <p>
            College and department holidays, seminars, examinations and
            functions. All dates and times are in IST.
          </p>
        </div>
        <div className="campus-actions">
          {canManageEvent(props.user) && (
            <button className="btn primary" onClick={() => setEditor("new")}>
              <Icon name="Plus" size={17} />
              Add entry
            </button>
          )}
          {["admin", "principal", "hod"].includes(props.user.role) && (
            <button
              className="btn secondary"
              onClick={() => setEditor("holiday")}
            >
              Add holiday
            </button>
          )}
        </div>
      </div>
      <div className="campus-filters">
        <label className="field">
          <span>Category</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {eventCategories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Scope</span>
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">All available entries</option>
            <option value="college">Entire college</option>
            {props.data.departments
              ?.filter((d) => d.type === "Academic")
              .map((d) => (
                <option value={d.id} key={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
        </label>
        <label className="campus-checkbox">
          <input
            type="checkbox"
            checked={showCancelled}
            onChange={(e) => setShowCancelled(e.target.checked)}
          />
          Show cancelled entries
        </label>
      </div>
      <div className="campus-calendar-layout">
        <section className="panel campus-month" aria-label="Month calendar">
          <div className="campus-month-toolbar">
            <div className="campus-actions">
              <button
                className="icon-button"
                aria-label="Previous month"
                disabled={month === "1900-01"}
                onClick={() => goToMonth(shiftMonth(month, -1))}
              >
                <Icon name="ChevronLeft" />
              </button>
              <h3>
                {new Date(month + "-01T12:00:00Z").toLocaleDateString("en-IN", {
                  month: "long",
                  year: "numeric",
                  timeZone: "UTC",
                })}
              </h3>
              <button
                className="icon-button"
                aria-label="Next month"
                disabled={month === "2100-12"}
                onClick={() => goToMonth(shiftMonth(month, 1))}
              >
                <Icon name="ChevronRight" />
              </button>
            </div>
            <div className="campus-actions">
              <input
                aria-label="Calendar month"
                type="month"
                min="1900-01"
                max="2100-12"
                value={month}
                onChange={(e) => goToMonth(e.target.value)}
              />
              <button
                className="btn secondary small"
                onClick={() => {
                  setMonth(currentDay.slice(0, 7));
                  setSelected(currentDay);
                }}
              >
                Today
              </button>
            </div>
          </div>
          <div className="campus-weekdays">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="campus-days">
            {calendarDays(month).map((day, index) => {
              const entries = records.filter((record) =>
                eventOnDay(record, day),
              );
              const holiday = entries.some(
                (record) =>
                  record.data.category === "Holiday" &&
                  record.data.status !== "Cancelled",
              );
              return (
                <button
                  key={day}
                  type="button"
                  data-calendar-day={day}
                  aria-label={`${niceDate(day)}${day === currentDay ? ", Today" : ""}, ${entries.length} entries${holiday ? ", Holiday" : ""}`}
                  aria-pressed={day === selected}
                  aria-current={day === currentDay ? "date" : undefined}
                  className={
                    "campus-day" +
                    (day.slice(0, 7) !== month ? " outside" : "") +
                    (day === selected ? " selected" : "") +
                    (index % 7 >= 5 ? " weekend" : "") +
                    (holiday ? " has-holiday" : "")
                  }
                  onClick={() => {
                    setSelected(day);
                    if (day.slice(0, 7) !== month) setMonth(day.slice(0, 7));
                  }}
                >
                  <span
                    className={
                      "campus-day-number" +
                      (day === currentDay ? " is-today" : "")
                    }
                  >
                    {Number(day.slice(8))}
                  </span>
                  <span className="campus-day-entries">
                    {entries.slice(0, 2).map((record) => (
                      <span
                        key={record.id}
                        className={
                          record.data.category === "Holiday" ? "holiday" : ""
                        }
                      >
                        {record.data.status === "Cancelled"
                          ? "Cancelled: "
                          : ""}
                        {record.data.title}
                      </span>
                    ))}
                    {entries.length > 2 && (
                      <small>+{entries.length - 2} more</small>
                    )}
                  </span>
                  {!!entries.length && (
                    <span className="campus-mobile-count">
                      {entries.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="campus-note campus-calendar-legend">
            <span className="holiday-dot" /> Published holiday · Shaded weekends
            are not automatically college holidays.
          </p>
        </section>
        <Panel
          title={niceDate(selected)}
          icon="CalendarDays"
          className="campus-agenda"
        >
          <p className="campus-note padded">
            {new Date(selected + "T12:00:00Z").toLocaleDateString("en-IN", {
              weekday: "long",
              timeZone: "UTC",
            })}{" "}
            · {selectedEvents.length} entries
          </p>
          {selectedEvents.length ? (
            <div className="campus-stack padded">
              {selectedEvents.map((record) => (
                <EventCard
                  key={record.id}
                  record={record}
                  {...props}
                  onEdit={setEditor}
                />
              ))}
            </div>
          ) : (
            <Empty
              title="No published entries"
              text="No holiday or event is listed for this day and these filters."
              icon="CalendarDays"
            />
          )}
        </Panel>
      </div>
      {editor && (
        <CalendarEntryForm
          {...props}
          record={typeof editor === "object" ? editor : undefined}
          day={selected}
          holiday={editor === "holiday"}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}
