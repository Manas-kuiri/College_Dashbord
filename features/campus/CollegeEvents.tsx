import { useState } from "react";
import { Empty } from "@/components/ui/Primitives";
import { canManageEvent, eventCategories } from "@/lib/campus";
import { today } from "@/lib/utils";
import type { SchoolRecord } from "@/lib/types";
import { CalendarEntryForm, type CampusProps } from "./CalendarEntryForm";
import { EventCard } from "./EventCard";

export function CollegeEvents(props: CampusProps) {
  const [period, setPeriod] = useState("Upcoming"),
    [category, setCategory] = useState(""),
    [search, setSearch] = useState("");
  const [editor, setEditor] = useState<SchoolRecord | "new" | null>(null);
  const day = today();
  const events = props.data.records
    .filter(
      (record) =>
        record.kind === "events" && record.data.category !== "Holiday",
    )
    .filter(
      ({ data }) =>
        (!category || data.category === category) &&
        `${data.title} ${data.venue} ${data.organizer} ${data.details}`
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (period === "Cancelled"
          ? data.status === "Cancelled"
          : data.status !== "Cancelled" &&
            (period === "Upcoming"
              ? String(data.endDate || data.date) >= day
              : String(data.endDate || data.date) < day)),
    )
    .sort(
      (a, b) =>
        (period === "Past" ? -1 : 1) *
        String(a.data.date).localeCompare(String(b.data.date)),
    );
  return (
    <div className="campus-stack">
      <div className="campus-page-intro">
        <div>
          <p className="eyebrow">BE PART OF CAMPUS LIFE</p>
          <h2>Events & functions</h2>
          <p>
            Discover college functions and events shared with your department.
            Holidays are listed in the college calendar.
          </p>
        </div>
        {canManageEvent(props.user) && (
          <button className="btn primary" onClick={() => setEditor("new")}>
            Publish event
          </button>
        )}
      </div>
      <div className="campus-filters">
        <label className="field">
          <span>When</span>
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            {["Upcoming", "Past", "Cancelled"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Event category</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All events</option>
            {eventCategories
              .filter((value) => value !== "Holiday")
              .map((value) => (
                <option key={value}>{value}</option>
              ))}
          </select>
        </label>
        <label className="field campus-search">
          <span>Search events</span>
          <input
            type="search"
            value={search}
            placeholder="Title, venue or organizer"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {events.length ? (
        <div className="campus-event-grid">
          {events.map((record) => (
            <EventCard
              key={record.id}
              {...props}
              record={record}
              onEdit={setEditor}
            />
          ))}
        </div>
      ) : (
        <section className="panel">
          <Empty
            title="No matching events"
            text="Published functions, seminars and activities will appear here. Try another period or category."
            icon="PartyPopper"
          />
        </section>
      )}
      {editor && (
        <CalendarEntryForm
          {...props}
          record={typeof editor === "object" ? editor : undefined}
          day={day}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}
