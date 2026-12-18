import { Badge } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import { canManageEvent } from "@/lib/campus";
import { niceDate } from "@/lib/utils";
import type { SchoolData, SchoolRecord, User } from "@/lib/types";

export function EventCard({
  record,
  data,
  user,
  onEdit,
}: {
  record: SchoolRecord;
  data: SchoolData;
  user: User;
  onEdit: (record: SchoolRecord) => void;
}) {
  const event = record.data;
  const scope = event.departmentId
    ? data.departments?.find(
        (department) => department.id === event.departmentId,
      )?.name || "Department"
    : "Entire college";
  return (
    <article
      className={
        "campus-event " +
        (event.category === "Holiday" ? "holiday" : "") +
        (event.status === "Cancelled" ? " cancelled" : "")
      }
    >
      <div className="campus-card-heading">
        <div className="campus-badges">
          <Badge>{event.category}</Badge>
          <Badge kind={event.status === "Cancelled" ? "red" : "teal"}>
            {event.status || "Published"}
          </Badge>
        </div>
        {canManageEvent(user, event) && (
          <button className="text-button" onClick={() => onEdit(record)}>
            Edit entry
          </button>
        )}
      </div>
      <h3>{event.title}</h3>
      <div className="campus-meta">
        <span>
          <Icon name="CalendarDays" size={15} />
          {niceDate(String(event.date))}
          {event.endDate && event.endDate !== event.date
            ? " – " + niceDate(String(event.endDate))
            : ""}
        </span>
        <span>
          <Icon name="Clock" size={15} />
          {event.startTime
            ? `${event.startTime} – ${event.endTime} IST`
            : "All day"}
        </span>
        {event.venue && (
          <span>
            <Icon name="MapPin" size={15} />
            {event.venue}
          </span>
        )}
        <span>
          <Icon name="Users" size={15} />
          {scope} · {event.audience === "All" ? "Everyone" : event.audience}
        </span>
      </div>
      <p className="campus-description">{event.details}</p>
      {event.organizer && (
        <p className="campus-note">Organized by {event.organizer}</p>
      )}
      {event.updatedByName && (
        <small className="campus-note">Updated by {event.updatedByName}</small>
      )}
    </article>
  );
}
