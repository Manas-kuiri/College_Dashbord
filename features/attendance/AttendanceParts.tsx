import { Badge } from "@/components/ui/Primitives";
import { Icon } from "@/components/ui/Icon";
import type { StaffAttendanceEntry } from "@/lib/staff-attendance";

export function AttendanceStatus({
  entry,
}: {
  entry: StaffAttendanceEntry | null;
}) {
  return (
    <Badge kind={entry ? "success" : "neutral"}>
      {entry
        ? entry.checkedOutAt
          ? "Checked out"
          : "Checked in"
        : "Not marked"}
    </Badge>
  );
}
export function AttendanceFeedback({
  error,
  loading,
}: {
  error: string;
  loading: boolean;
}) {
  if (error)
    return (
      <div className="staff-attendance-error" role="alert">
        <Icon name="TriangleAlert" size={18} />
        <span>{error}</span>
      </div>
    );
  return loading ? (
    <p className="staff-attendance-loading" role="status">
      <Icon name="LoaderCircle" className="spin" size={16} /> Updating
      attendance…
    </p>
  ) : null;
}
