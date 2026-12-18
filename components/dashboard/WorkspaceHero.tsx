import type { Role, User } from "@/lib/types";
import { roleLabels, rolePages } from "@/lib/access";
import { collegeBranding } from "@/lib/branding";
import { niceDate, today } from "@/lib/utils";
import { CollegeLogo } from "@/components/ui/CollegeLogo";
import { Icon } from "@/components/ui/Icon";

const descriptions: Record<Role, string> = {
  student: "Your learning, progress and campus life, all in one place.",
  teacher:
    "Plan your classes, support your students and keep their progress in view.",
  hod: "A clear view of your department, your teaching team and your students.",
  principal:
    "Keep your college, its people and its everyday operations connected.",
  admin: "Keep your college, its people and its everyday operations connected.",
  clerk:
    "A simpler workspace for admissions, student records and college services.",
  accountant:
    "Keep college collections, payments and financial records in order.",
  librarian: "Connect your readers with the books and resources they need.",
  exam_officer:
    "Coordinate examinations, assessments and results with clarity.",
};
const campusActions = [
  ["calendar", "College calendar", "CalendarDays"],
  ["events", "Events & functions", "CalendarHeart"],
] as const;

export function WorkspaceHero({
  user,
  navigate,
}: {
  user: User;
  navigate: (page: string) => void;
}) {
  const actions =
    user.role === "student"
      ? [
          ["daily-progress", "My daily progress", "TrendingUp"],
          campusActions[0],
        ]
      : [
          ["my-staff-attendance", "My attendance", "CalendarCheck"],
          ...campusActions,
        ];
  return (
    <section className="workspace-hero" aria-labelledby="workspace-welcome">
      <img
        className="workspace-hero-photo"
        src={collegeBranding.campus}
        alt=""
        aria-hidden="true"
      />
      <div className="workspace-hero-body">
        <span className="workspace-college">
          <CollegeLogo size={32} decorative />
          {collegeBranding.name}
        </span>
        <h2 id="workspace-welcome">
          Welcome back, {user.name.trim().split(/\s+/)[0]}.
        </h2>
        <p>{descriptions[user.role]}</p>
        <div className="workspace-context">
          <span>
            <Icon name="BadgeCheck" size={14} />
            {roleLabels[user.role]}
          </span>
          {user.departmentName && (
            <span>
              <Icon name="Building2" size={14} />
              {user.departmentName}
            </span>
          )}
        </div>
      </div>
      <div className="workspace-hero-tools">
        <span className="workspace-date">
          <Icon name="CalendarDays" size={15} />
          {niceDate(today())}
        </span>
        <div className="workspace-campus-actions">
          {actions
            .filter(([page]) => rolePages[user.role].includes(page))
            .map(([page, label, icon]) => (
              <button key={page} type="button" onClick={() => navigate(page)}>
                <Icon name={icon} size={16} />
                {label}
                <Icon name="ArrowUpRight" size={14} />
              </button>
            ))}
        </div>
      </div>
    </section>
  );
}
