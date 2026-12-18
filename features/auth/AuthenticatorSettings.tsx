"use client";
import { useRef, useState } from "react";
import type { User } from "@/lib/types";
import { api } from "@/lib/utils";

export function AuthenticatorSettings({
  user,
  onChanged,
}: {
  user: User;
  onChanged: () => void;
}) {
  const [password, setPassword] = useState(""),
    [code, setCode] = useState("");
  const [secret, setSecret] = useState(""),
    [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const submitting = useRef(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await api<{ secret?: string; recoveryCodes?: string[] }>(
        "/api/security",
        {
          action: user.mfaEnabled
            ? "recovery-codes"
            : secret
              ? "enable"
              : "begin",
          password,
          code,
        },
      );
      if (response.secret) setSecret(response.secret);
      if (response.recoveryCodes) {
        setCodes(response.recoveryCodes);
        setSecret("");
        setPassword("");
        setCode("");
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to update your authenticator.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  function downloadCodes() {
    const blob = new Blob(
      [
        `Raghunathpur College\nAccount: ${user.email}\nKeep these one-use recovery codes private.\n\n${codes.join("\n")}\n`,
      ],
      { type: "text/plain" },
    );
    const url = URL.createObjectURL(blob),
      link = document.createElement("a");
    link.href = url;
    link.download = "college-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section className="panel padded narrow-panel security-panel">
      <h2>
        {codes.length
          ? "Save your recovery codes"
          : user.mfaEnabled
            ? "Authenticator enabled"
            : "Protect your account"}
      </h2>
      {codes.length ? (
        <>
          <p>
            These codes are shown once. Keep them somewhere private, separate
            from your password. Each code can replace an authenticator code for
            one sign-in.
          </p>
          <ul className="recovery-codes">
            {codes.map((value) => (
              <li key={value}>
                <code>{value}</code>
              </li>
            ))}
          </ul>
          <button
            className="btn secondary"
            type="button"
            onClick={downloadCodes}
          >
            Download recovery codes
          </button>
          <label className="security-check">
            <input
              type="checkbox"
              checked={saved}
              onChange={(event) => setSaved(event.target.checked)}
            />{" "}
            I have saved my recovery codes securely.
          </label>
          <button
            className="btn primary"
            type="button"
            disabled={!saved}
            onClick={() => {
              setCodes([]);
              onChanged();
            }}
          >
            Continue to my account
          </button>
        </>
      ) : (
        <>
          <p className="muted">
            {user.mfaEnabled
              ? "Sign-in requires your password and an authenticator or unused recovery code. Regenerating recovery codes replaces all previous codes."
              : "Add a time-based account in your authenticator app. Principal, Super Administrator and Accounts roles must complete this before accessing college data."}
          </p>
          <form onSubmit={submit} aria-busy={busy}>
            <fieldset disabled={busy} className="payment-fields">
              <label className="security-field">
                Current password
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  maxLength={128}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              {secret && (
                <div className="authenticator-secret">
                  <p>
                    Choose <strong>Enter setup key</strong> in your
                    authenticator. Name:{" "}
                    <strong>Raghunathpur College · {user.email}</strong>. Type:{" "}
                    <strong>Time based</strong>.
                  </p>
                  <code>{secret}</code>
                  <p>Setup expires after 10 minutes. Keep this key private.</p>
                </div>
              )}
              {(secret || user.mfaEnabled) && (
                <label className="security-field">
                  {user.mfaEnabled
                    ? "Authenticator or recovery code"
                    : "Six-digit authenticator code"}
                  <input
                    autoComplete="one-time-code"
                    required
                    maxLength={32}
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                  />
                </label>
              )}
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <div className="form-actions">
                <button className="btn primary" disabled={busy}>
                  {busy
                    ? "Verifying…"
                    : user.mfaEnabled
                      ? "Generate new recovery codes"
                      : secret
                        ? "Verify and enable authenticator"
                        : "Set up authenticator"}
                </button>
                {secret && (
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      setSecret("");
                      setCode("");
                      setError("");
                    }}
                  >
                    Start again
                  </button>
                )}
              </div>
            </fieldset>
          </form>
          <p className="form-hint">
            Lost your authenticator? Sign in with an unused recovery code. If
            both are lost, contact the server owner for verified account
            recovery.
          </p>
        </>
      )}
    </section>
  );
}
