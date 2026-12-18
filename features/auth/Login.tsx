"use client";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { CollegeLogo } from "@/components/ui/CollegeLogo";
import { api } from "@/lib/utils";
import { roleLabels } from "@/lib/access";
import {
  campusPhotos,
  collegeBranding,
  type CampusPhoto,
} from "@/lib/branding";
import { CampusBackdrop } from "@/components/ui/CampusBackdrop";
import type { Role } from "@/lib/types";
import { CampusStory } from "./CampusStory";
import { useLoginMotion } from "./useLoginMotion";

const roleHints: Record<Role, string> = {
  student: "Your progress, attendance and campus life.",
  teacher: "Your classes, students and daily teaching workspace.",
  hod: "Your department, faculty and academic overview.",
  principal: "Your college, departments and administration.",
  admin: "Your college administration and account controls.",
  clerk: "Admissions, student records and college office services.",
  accountant: "Fee collections, accounts and financial reports.",
  librarian: "Books, student borrowing and library circulation.",
  exam_officer: "Examinations, assessment records and results.",
};
const quickRoles: { role: Role; label: string; icon: string }[] = [
  { role: "student", label: "Student", icon: "GraduationCap" },
  { role: "teacher", label: "Faculty", icon: "BookOpen" },
  { role: "principal", label: "Administration", icon: "ShieldCheck" },
];

export function Login({
  onLogin,
  loginEnabled = true,
}: {
  onLogin: () => void;
  loginEnabled?: boolean;
}) {
  const [role, setRole] = useState<Role>("principal"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState(""),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [helpOpen, setHelpOpen] = useState(false);
  const motion = useLoginMotion();
  const [photo, setPhoto] = useState<CampusPhoto>(campusPhotos[0]);
  function chooseRole(next: Role) {
    setRole(next);
    setError("");
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !loginEnabled) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/auth", {
        action: "login",
        role,
        email,
        password,
        ...(code.trim() ? { code: code.trim() } : {}),
      });
      setPassword("");
      setCode("");
      onLogin();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="college-login" data-motion={motion.allowed ? "on" : "off"}>
      <CampusBackdrop photo={photo} className="rc-login-backdrop" />
      <a className="rc-skip-link" href="#college-sign-in">
        Skip to sign in
      </a>
      <header className="rc-login-header">
        <div className="rc-college-identity">
          <CollegeLogo size={46} decorative />
          <div>
            <strong>{collegeBranding.name}</strong>
            <span>
              EST. {collegeBranding.established}
              <i />
              {collegeBranding.location}
            </span>
          </div>
        </div>
        <div className="rc-header-actions">
          <span className="rc-portal-label">CAMPUS PORTAL</span>
          <button
            className="rc-motion-button"
            type="button"
            onClick={motion.toggle}
            disabled={motion.reduced}
            aria-label={
              motion.reduced
                ? "Reduced motion enabled by your device"
                : motion.allowed
                  ? "Pause animations"
                  : "Enable animations"
            }
            aria-pressed={!motion.allowed}
            title={
              motion.reduced
                ? "Your device prefers reduced motion"
                : motion.allowed
                  ? "Pause animations"
                  : "Enable animations"
            }
          >
            <Icon name={motion.allowed ? "Pause" : "Play"} size={20} />
          </button>
          <a
            className="rc-website-link"
            href={collegeBranding.website}
            target="_blank"
            rel="noopener noreferrer"
          >
            College website
            <Icon name="ArrowUpRight" size={17} />
          </a>
        </div>
      </header>
      <main className="rc-login-main">
        <CampusStory photo={photo} onPhotoChange={setPhoto} />
        <section
          className="rc-signin-section"
          aria-labelledby="sign-in-heading"
          id="college-sign-in"
          tabIndex={-1}
        >
          <div className="rc-signin-topline">
            <span className="rc-signin-badge">
              <Icon name="ShieldCheck" size={18} />
              COLLEGE PORTAL
            </span>
            <span className="rc-mini-line" />
          </div>
          <div className="rc-welcome">
            <CollegeLogo size={44} />
            <p className="rc-overline">YOUR CAMPUS WORKSPACE</p>
            <h2 id="sign-in-heading">
              {loginEnabled ? "Welcome back." : "We’re getting ready."}
            </h2>
            <p>
              {loginEnabled
                ? "Choose your role and step into your workspace."
                : "Contact the Principal’s office to activate college access."}
            </p>
          </div>
          {loginEnabled && (
            <form className="rc-login-form" onSubmit={submit} aria-busy={busy}>
              <fieldset disabled={busy}>
                <legend className="rc-visually-hidden">
                  Your college login
                </legend>
                <div
                  className="rc-quick-roles"
                  role="group"
                  aria-label="Quick role selection"
                >
                  {quickRoles.map((option) => (
                    <button
                      type="button"
                      key={option.role}
                      aria-pressed={role === option.role}
                      onClick={() => chooseRole(option.role)}
                    >
                      <Icon name={option.icon} size={18} />
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
                <label className="rc-field" htmlFor="login-role">
                  <span>
                    Account role <small>All college roles</small>
                  </span>
                  <div className="rc-role-select">
                    <select
                      id="login-role"
                      name="role"
                      value={role}
                      onChange={(event) =>
                        chooseRole(event.target.value as Role)
                      }
                    >
                      {(Object.keys(roleLabels) as Role[]).map((value) => (
                        <option key={value} value={value}>
                          {value === "principal"
                            ? "Principal"
                            : roleLabels[value]}
                        </option>
                      ))}
                    </select>
                    <Icon name="ChevronDown" size={17} />
                  </div>
                </label>
                <p className="rc-role-hint" key={role}>
                  <span />
                  {roleHints[role]}
                </p>
                <label className="rc-field" htmlFor="login-email">
                  <span>
                    {role === "student"
                      ? "Student email / Gmail"
                      : "Email address"}
                  </span>
                  <div className="rc-input">
                    <Icon name="Mail" size={18} />
                    <input
                      id="login-email"
                      name="username"
                      type={role === "student" ? "text" : "email"}
                      inputMode={role === "student" ? "text" : "email"}
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-describedby={
                        role === "student" ? "student-login-help" : undefined
                      }
                      required
                      maxLength={200}
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder={
                        role === "student"
                          ? "Your admission email"
                          : "Your account email"
                      }
                    />
                  </div>
                </label>
                {role === "student" && (
                  <p className="rc-field-help" id="student-login-help">
                    Use your admission email and college-issued password.
                    Previously issued Student Login IDs also work.
                  </p>
                )}
                <label className="rc-field" htmlFor="login-password">
                  <span>Password</span>
                  <div className="rc-input">
                    <Icon name="LockKeyhole" size={18} />
                    <input
                      id="login-password"
                      name="password"
                      type={show ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter your password"
                    />
                    <button
                      className="rc-password-toggle"
                      type="button"
                      aria-label={show ? "Hide password" : "Show password"}
                      aria-pressed={show}
                      onClick={() => setShow(!show)}
                    >
                      <Icon name={show ? "EyeOff" : "Eye"} size={18} />
                    </button>
                  </div>
                </label>
                <label className="rc-field" htmlFor="login-code">
                  <span>
                    Authenticator / recovery code <small>(if enabled)</small>
                  </span>
                  <div className="rc-input">
                    <Icon name="ShieldCheck" size={18} />
                    <input
                      id="login-code"
                      name="code"
                      autoComplete="one-time-code"
                      maxLength={32}
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                      placeholder="Code from your authenticator"
                    />
                  </div>
                </label>
                <div className="rc-login-support">
                  <span>
                    <Icon name="LockKeyhole" size={16} />
                    College-issued accounts only
                  </span>
                  <button
                    type="button"
                    onClick={() => setHelpOpen(!helpOpen)}
                    aria-expanded={helpOpen}
                    aria-controls="login-support-details"
                  >
                    Need help signing in?
                  </button>
                </div>
                {error && (
                  <div className="rc-login-error" role="alert">
                    <Icon name="TriangleAlert" size={18} />
                    <span>{error}</span>
                  </div>
                )}
                <button
                  className="rc-signin-button"
                  type="submit"
                  disabled={busy}
                  aria-label={
                    busy ? "Signing in" : `Sign in as ${roleLabels[role]}`
                  }
                >
                  <span>{busy ? "Signing in…" : "Sign in to your portal"}</span>
                  <Icon
                    name={busy ? "LoaderCircle" : "ArrowUpRight"}
                    size={20}
                    className={busy ? "spin" : ""}
                  />
                </button>
              </fieldset>
            </form>
          )}
          {helpOpen && (
            <div id="login-support-details" className="rc-support-details">
              <strong>Your college can help.</strong>
              <p>
                Students: contact the college office for your login details.
                Staff: contact the Principal for account approval or password
                recovery. Use your college-issued password, not your Gmail
                password.
              </p>
            </div>
          )}
          <div className="rc-access-note">
            <Icon name="ShieldCheck" size={17} />
            <p>
              One account. Your own workspace.
              <br />
              <span>Access is managed by your college.</span>
            </p>
          </div>
        </section>
      </main>
      <footer className="rc-login-footer">
        <span>
          © {new Date().getFullYear()} {collegeBranding.name}
        </span>
        <span>
          Learning together. Moving forward.
          <span className="rc-footer-dot" />
        </span>
      </footer>
    </div>
  );
}
