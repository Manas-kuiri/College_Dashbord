import { workModules, workPages } from "@/lib/workspace";
import { WorkWorkspace } from "@/features/work/WorkWorkspace";
import { InstallPortal } from "@/features/work/InstallPortal";
("use client");
import { AccountEntry } from "@/features/access/AccountEntry";
import { collegeName } from "@/lib/college";
import { CollegeDashboard } from "@/features/college/CollegeDashboard";
import { Services } from "@/features/college/Services";
import { Coursework } from "@/features/college/Coursework";
import { Library } from "@/features/college/Library";
import { Allocations } from "@/features/college/Allocations";
import { CollegeCalendar } from "@/features/campus/CollegeCalendar";
import { CollegeEvents } from "@/features/campus/CollegeEvents";
import { DailyProgress } from "@/features/progress/DailyProgress";
import { MyStaffAttendance } from "@/features/attendance/MyStaffAttendance";
import { StaffAttendanceReport } from "@/features/attendance/StaffAttendanceReport";
import { AccessManager } from "@/features/access/AccessManager";
import {
  ApprovalSummary,
  RoleDashboard,
  AcademicRoster,
  StaffProfile,
} from "@/features/access/Workspaces";
import {
  navigationFor,
  rolePages,
  roleLabels,
  canWriteModule,
  canDeleteModule,
  financeRoles,
} from "@/lib/access";
import { useCallback, useEffect, useState } from "react";
import type { SchoolData, User } from "@/lib/types";
import { modules, titles } from "@/lib/config";
import { api, csvDownload } from "@/lib/utils";
import { Icon } from "@/components/ui/Icon";
import { CollegeLogo } from "@/components/ui/CollegeLogo";
import { CampusBackdrop } from "@/components/ui/CampusBackdrop";
import { campusPhotos } from "@/lib/branding";
import { WorkspaceHero } from "./WorkspaceHero";
import { Loading, Modal, Panel } from "@/components/ui/Primitives";
import { Login } from "@/features/auth/Login";
import { AuthenticatorSettings } from "@/features/auth/AuthenticatorSettings";
import { Overview } from "./Overview";
import { RecordManager } from "@/features/school/RecordManager";
import { StudentForm, Students, Promotion } from "@/features/school/Students";
import { CollectPayment, Payments } from "@/features/school/Payments";
import { AttendanceView, Results, Schedule } from "@/features/school/Academics";
import {
  PasswordView,
  Profile,
  Reminders,
  Reports,
  SettingsView,
} from "@/features/school/Administration";
export function SchoolApp() {
  const [user, setUser] = useState<User | null>(null),
    [loginEnabled, setLoginEnabled] = useState(true),
    [loading, setLoading] = useState(true),
    [data, setData] = useState<SchoolData | null>(null),
    [error, setError] = useState(""),
    [page, setPage] = useState("dashboard"),
    [menu, setMenu] = useState(false),
    [collection, setCollection] = useState<string | null>(null),
    [toast, setToast] = useState(""),
    [theme, setTheme] = useState("teal");
  const [language, setLanguage] = useState(
    () => localStorage.getItem("college-language") || "en",
  );
  const [refreshing, setRefreshing] = useState(false);
  async function refreshData() {
    setRefreshing(true);
    try {
      setData(await api("/api/school"));
      setToast("Dashboard updated");
    } catch (error: any) {
      setToast(error.message);
    } finally {
      setRefreshing(false);
    }
  }
  const authenticate = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const auth = await api("/api/auth");
      setUser(auth.user);
      setLoginEnabled(auth.loginEnabled !== false);
      if (
        auth.user &&
        !auth.user.mustChangePassword &&
        !auth.user.mfaSetupRequired
      )
        setData(await api("/api/school"));
      else setData(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    authenticate();
    const saved = localStorage.getItem("dce-theme");
    if (saved) setTheme(saved);
  }, [authenticate]);
  useEffect(() => {
    if (toast) {
      const timeout = setTimeout(() => setToast(""), 5000);
      return () => clearTimeout(timeout);
    }
  }, [toast]);
  useEffect(() => {
    if (!menu) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menu]);
  useEffect(() => {
    const update = () => {
      const wanted = window.location.hash.slice(1) || "dashboard";
      const allowed = rolePages[user?.role || "student"];
      setPage(allowed.includes(wanted) ? wanted : "dashboard");
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [user]);
  useEffect(() => {
    if (
      user?.role !== "student" ||
      user.mustChangePassword ||
      user.mfaSetupRequired
    )
      return;
    let active = true,
      running = false;
    const refresh = async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        const next = await api("/api/school");
        if (active) setData(next);
      } catch {
        /* Keep the current view during temporary network failures. Manual refresh reports errors. */
      } finally {
        running = false;
      }
    };
    const interval = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [user?.id, user?.role, user?.mustChangePassword, user?.mfaSetupRequired]);
  function navigate(p: string) {
    if (!user || !rolePages[user.role].includes(p)) return;
    setPage(p);
    setMenu(false);
    window.location.hash = p;
    window.scrollTo(0, 0);
  }
  async function mutate(body: Record<string, any>, message = "Saved") {
    const result = await api("/api/school", body);
    try {
      setData(await api("/api/school"));
      setToast(message);
    } catch {
      setToast(
        "Saved successfully. Refresh the dashboard to see the latest data.",
      );
    }
    return result;
  }
  async function logout() {
    try {
      await api("/api/auth", { action: "logout" });
      setUser(null);
      setData(null);
      setPage("dashboard");
      window.location.hash = "";
      await authenticate();
    } catch (e: any) {
      setToast(e.message);
    }
  }
  function exportData() {
    if (!data) return;
    const rows = [
      ...data.students.map((s) => ({
        type: "student",
        id: s.id,
        data: JSON.stringify(s),
      })),
      ...data.payments.map((p) => ({
        type: "payment",
        id: p.id,
        data: JSON.stringify(p),
      })),
      ...data.records.map((r) => ({
        type: r.kind,
        id: r.id,
        data: JSON.stringify(r.data),
      })),
      ...data.attendance.map((a) => ({
        type: "attendance",
        id: a.id,
        data: JSON.stringify(a),
      })),
    ];
    if (!rows.length) {
      setToast("There are no records to export yet.");
      return;
    }
    csvDownload("college-data-export", rows);
    setToast("College data exported");
  }
  if (loading) return <Loading />;
  if (error)
    return (
      <div className="full-error">
        <Icon name="TriangleAlert" size={36} />
        <h1>Unable to load your college</h1>
        <p>{error}</p>
        <button className="btn primary" onClick={authenticate}>
          Try again
        </button>
      </div>
    );
  if (!user)
    return (
      <Login
        loginEnabled={loginEnabled}
        onLogin={() => {
          window.location.hash = "dashboard";
          authenticate();
        }}
      />
    );
  if (user.mustChangePassword || user.mfaSetupRequired)
    return (
      <main className="account-security-gate">
        <CollegeLogo size={54} />
        <h1>Secure your college account</h1>
        <p>
          {user.mustChangePassword
            ? "Choose your own password before entering the portal."
            : "Complete authenticator setup to protect your college access."}
        </p>
        {user.mustChangePassword ? (
          <PasswordView
            notify={setToast}
            onChanged={authenticate}
            mfaEnabled={user.mfaEnabled}
          />
        ) : (
          <AuthenticatorSettings user={user} onChanged={authenticate} />
        )}
        <button className="btn secondary" onClick={logout}>
          Sign out
        </button>
      </main>
    );
  if (!data) return <Loading />;
  const admin = ["admin", "principal"].includes(user.role),
    navigation = navigationFor(user.role),
    settings = data.records.find((r) => r.kind === "settings")?.data,
    school = String(settings?.name || collegeName);
  const collect = (id?: string) => setCollection(id || "");
  let content;
  if (workPages.includes(page))
    content = (
      <WorkWorkspace
        key={page + user.id}
        module={page}
        user={user}
        language={language}
      />
    );
  else if (page === "accounts" || page === "departments")
    content = (
      <AccessManager
        data={data}
        view={page}
        onChanged={async () => setData(await api("/api/school"))}
      />
    );
  else if (page === "account-entry")
    content = <AccountEntry user={user} navigate={navigate} />;
  else if (page === "roster" || page === "team")
    content = <AcademicRoster data={data} team={page === "team"} />;
  else if (page === "services")
    content = (
      <Services
        user={user}
        school={data}
        onSchoolChange={async () => setData(await api("/api/school"))}
      />
    );
  else if (page === "coursework")
    content = <Coursework user={user} school={data} />;
  else if (page === "library") content = <Library user={user} school={data} />;
  else if (page === "allocations")
    content = <Allocations user={user} school={data} />;
  else if (page === "calendar")
    content = <CollegeCalendar user={user} data={data} mutate={mutate} />;
  else if (page === "events")
    content = <CollegeEvents user={user} data={data} mutate={mutate} />;
  else if (page === "my-staff-attendance")
    content = <MyStaffAttendance key={user.id + user.role} user={user} />;
  else if (page === "staff-attendance-report")
    content = <StaffAttendanceReport key={user.id + user.role} user={user} />;
  else if (
    page === "daily-progress" ||
    (page === "attendance-report" && user.role === "student")
  )
    content = (
      <DailyProgress
        user={user}
        data={data}
        mutate={mutate}
        navigate={navigate}
      />
    );
  else if (page === "dashboard")
    content = ["admin", "principal", "librarian", "exam_officer"].includes(
      user.role,
    ) ? (
      <>
        {admin && <ApprovalSummary navigate={navigate} />}
        <CollegeDashboard user={user} school={data} navigate={navigate} />
      </>
    ) : user.role === "student" ? (
      <>
        <Overview
          data={data}
          user={user}
          navigate={navigate}
          collect={collect}
          exportData={exportData}
        />
      </>
    ) : (
      <RoleDashboard user={user} data={data} navigate={navigate} />
    );
  else if (page === "students" || page === "archive")
    content = (
      <Students
        key={page}
        data={data}
        mutate={mutate}
        archive={page === "archive"}
        canManageAccess={admin}
        canAdmit={user.role === "clerk"}
        navigate={navigate}
        collect={collect}
      />
    );
  else if (page === "admission")
    content = (
      <>
        <div className="page-intro">
          <p>Add a student and create their portal account.</p>
        </div>
        <Panel title="Student information" icon="UserPlus">
          <div className="padded">
            <StudentForm
              data={data}
              mutate={mutate}
              canManageAccess={admin}
              onDone={() => navigate("students")}
            />
          </div>
        </Panel>
      </>
    );
  else if (page === "payments" || page === "deletions")
    content = (
      <Payments
        key={page}
        data={data}
        mutate={mutate}
        isAdmin={financeRoles.includes(user.role)}
        allowVoid={admin}
        deleted={page === "deletions"}
        collect={collect}
      />
    );
  else if (page === "collect")
    content = (
      <section className="panel padded narrow-panel">
        <h2>Collect student fees</h2>
        <CollectPayment
          data={data}
          mutate={mutate}
          onDone={() => navigate("payments")}
        />
      </section>
    );
  else if (page === "promotion")
    content = <Promotion data={data} mutate={mutate} />;
  else if (page === "attendance" || page === "attendance-report")
    content = (
      <AttendanceView
        key={page}
        data={data}
        mutate={mutate}
        report={page === "attendance-report"}
        availableClasses={
          ["teacher", "hod"].includes(user.role)
            ? user.assignedClasses
            : undefined
        }
      />
    );
  else if (page === "results") content = <Results data={data} />;
  else if (page === "schedule")
    content = (
      <Schedule
        data={data}
        navigate={navigate}
        isAdmin={["admin", "principal", "hod", "exam_officer"].includes(
          user.role,
        )}
      />
    );
  else if (["reports", "session", "income", "salary-report"].includes(page))
    content = <Reports key={page} data={data} type={page} />;
  else if (page === "reminders")
    content = <Reminders data={data} notify={setToast} />;
  else if (page === "settings" || page === "admin-settings")
    content = (
      <SettingsView
        key={page}
        data={data}
        mutate={mutate}
        admin={page === "admin-settings"}
      />
    );
  else if (page === "password")
    content = (
      <>
        <PasswordView
          notify={setToast}
          onChanged={authenticate}
          mfaEnabled={user.mfaEnabled}
        />
        <AuthenticatorSettings user={user} onChanged={authenticate} />
      </>
    );
  else if (page === "profile")
    content =
      user.role === "student" ? (
        <Profile data={data} user={user} />
      ) : (
        <StaffProfile user={user} />
      );
  else if (modules[page])
    content = (
      <>
        {admin && page === "staff" && (
          <div className="hint-box department-help">
            <p>
              Staff directory entries are used for payroll. To assign a
              registered staff member’s dashboard role, department or teaching
              scope, open Accounts & approvals.
            </p>
            <button
              className="btn secondary"
              onClick={() => navigate("accounts")}
            >
              Accounts & approvals
            </button>
          </div>
        )}
        <RecordManager
          key={page}
          kind={page}
          data={data}
          mutate={mutate}
          readOnly={!canWriteModule(user.role, page)}
          canDelete={canDeleteModule(user.role, page)}
          user={user}
        />
      </>
    );
  return (
    <div className={"app theme-" + theme}>
      <a className="skip-link" href="#college-main-content">
        Skip to main content
      </a>
      <CampusBackdrop photo={campusPhotos[0]} className="dashboard-backdrop" />
      {menu && (
        <button
          className="sidebar-overlay"
          onClick={() => setMenu(false)}
          aria-label="Close navigation"
        />
      )}
      <aside
        id="college-navigation"
        className={"sidebar " + (menu ? "open" : "")}
      >
        <a
          className="brand"
          href="#dashboard"
          onClick={() => navigate("dashboard")}
        >
          <span className="brand-mark">
            <CollegeLogo size={42} decorative />
          </span>
          <span>
            <strong>{school}</strong>
            <small>Campus workspace</small>
          </span>
        </a>
        <div className="sidebar-user">
          <span className="avatar">{user.name[0]}</span>
          <div>
            <strong>{user.name}</strong>
            <span>
              <Icon name={admin ? "ShieldCheck" : "GraduationCap"} size={13} />
              {roleLabels[user.role]}
            </span>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {navigation.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-label">{group.label}</span>
              {group.items.map(([id, label, icon]) => (
                <a
                  key={id}
                  href={"#" + id}
                  className={
                    "nav-item " +
                    (page === id ? "active" : "") +
                    " " +
                    (["collect", "reminders"].includes(id)
                      ? "nav-highlight"
                      : "")
                  }
                  aria-current={page === id ? "page" : undefined}
                  onClick={() => navigate(id)}
                >
                  <Icon name={icon} size={18} />
                  <span>
                    {language === "bn" && workModules[id]
                      ? workModules[id].bn
                      : label}
                  </span>
                  {page === id && <span className="active-dot" />}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <button className="sidebar-logout" onClick={logout}>
          <Icon name="LogOut" size={18} /> Sign out
        </button>
        <div className="sidebar-bottom">
          <span className="brand-tiny">RC</span>
          <span>Your college, connected.</span>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-title">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              aria-controls="college-navigation"
              aria-expanded={menu}
              onClick={() => setMenu(true)}
            >
              <Icon name="Menu" />
            </button>
            <div>
              <h1>
                {workModules[page]
                  ? language === "bn"
                    ? workModules[page].bn
                    : workModules[page].title
                  : user.role !== "student"
                    ? titles[page] ||
                      (
                        {
                          accounts: "Accounts & approvals",
                          departments: "Departments",
                          roster: "My students",
                          team: "Department team",
                        } as Record<string, string>
                      )[page]
                    : page === "dashboard"
                      ? "My dashboard"
                      : page === "payments"
                        ? "My fees"
                        : page === "attendance-report"
                          ? "My attendance"
                          : page === "results"
                            ? "My results"
                            : titles[page]}
              </h1>
              <p>
                {page === "dashboard"
                  ? `${roleLabels[user.role]} workspace`
                  : "Raghunathpur College / " + (titles[page] || "Dashboard")}
              </p>
            </div>
          </div>
          <div className="topbar-tools">
            <label>
              <span className="sr-only">Workspace language</span>
              <select
                className="college-language"
                aria-label="Workspace language"
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  localStorage.setItem("college-language", e.target.value);
                }}
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </label>
            <InstallPortal />
            <button
              className="icon-button"
              aria-label="Refresh dashboard data"
              title="Refresh dashboard data"
              disabled={refreshing}
              onClick={refreshData}
            >
              <Icon name="RefreshCw" className={refreshing ? "spin" : ""} />
            </button>
            <span className="session-badge">
              <Icon name="CalendarDays" size={17} />
              {settings?.session || "2026–27"}
            </span>
            <div className="theme-selector" aria-label="Accent color">
              {["purple", "teal", "blue"].map((t) => (
                <button
                  key={t}
                  className={"theme-dot " + t + (theme === t ? " chosen" : "")}
                  aria-label={"Use " + t + " theme"}
                  aria-pressed={theme === t}
                  onClick={() => {
                    setTheme(t);
                    localStorage.setItem("dce-theme", t);
                  }}
                />
              ))}
            </div>
            <button
              className="icon-button notifications"
              aria-label="View my tasks and notifications"
              onClick={() => navigate("tasks")}
            >
              <Icon name="Bell" />
              {data.records.some((r) => r.kind === "notices") && <i />}
            </button>
            <span className="avatar top-avatar">{user.name[0]}</span>
          </div>
        </header>
        <main className="content" id="college-main-content" tabIndex={-1}>
          {page === "dashboard" && (
            <WorkspaceHero user={user} navigate={navigate} />
          )}
          {content}
        </main>
        <footer className="footer">
          <span>
            © {new Date().getFullYear()} {school}
          </span>
          <span>
            <Icon name="ShieldCheck" size={14} />
            {roleLabels[user.role]} workspace
            <b>·</b>
            {settings?.session || "2026–27"}
          </span>
        </footer>
      </div>
      {collection !== null && (
        <Modal title="Quick fee collection" onClose={() => setCollection(null)}>
          <CollectPayment
            data={data}
            studentId={collection}
            mutate={mutate}
            onDone={() => setCollection(null)}
          />
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          <Icon name="CheckCircle2" size={20} />
          {toast}
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <Icon name="X" size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
