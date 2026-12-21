"use client";
import { useState } from "react";
import type { StudentFile } from "@/lib/admissions";
import { Icon } from "@/components/ui/Icon";

export function PrivateAttachments<
  T extends { photoId: string; signatureId: string; documentIds: string[] },
>({
  endpoint,
  documentKinds,
  subject,
  profile,
  files,
  onChange,
  onBusyChange,
  required,
  disabled = false,
}: {
  endpoint: string;
  documentKinds: Record<string, string>;
  subject: string;
  profile: T;
  files: StudentFile[];
  onChange: (profile: T, files: StudentFile[]) => void;
  onBusyChange: (busy: boolean) => void;
  required: boolean;
  disabled?: boolean;
}) {
  const [kind, setKind] = useState(
      Object.keys(documentKinds).find(
        (key) => !["photo", "signature"].includes(key),
      ) || "other",
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [unused, setUnused] = useState<StudentFile[] | null>(null);
  const fileUrl = (id: string, download = false) =>
    `${endpoint}?id=${encodeURIComponent(id)}${download ? "&download=1" : ""}`;
  function attach(file: StudentFile) {
    if (
      !["photo", "signature"].includes(file.kind) &&
      !profile.documentIds.includes(file.id) &&
      profile.documentIds.length >= 10
    ) {
      setError("Attach at most 10 supporting documents.");
      return;
    }
    const updated =
      file.kind === "photo"
        ? { ...profile, photoId: file.id }
        : file.kind === "signature"
          ? { ...profile, signatureId: file.id }
          : {
              ...profile,
              documentIds: [...new Set([...profile.documentIds, file.id])],
            };
    onChange(updated, [...files.filter((f) => f.id !== file.id), file]);
    setUnused((list) => list?.filter((f) => f.id !== file.id) || null);
  }
  async function upload(file: File | undefined, type: string) {
    if (!file) return;
    const maximum =
      (["photo", "signature"].includes(type) ? 2 : 5) * 1024 * 1024;
    if (file.size > maximum) {
      setError(`Use a file up to ${maximum / 1024 / 1024} MB.`);
      return;
    }
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", type);
      const response = await fetch(endpoint, {
        method: "POST",
        body: form,
      });
      const data = (await response.json()) as {
        file: StudentFile;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || "Upload failed.");
      attach(data.file);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not upload this file. Try again.",
      );
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  async function unusedFiles() {
    setError("");
    try {
      const r = await fetch(endpoint);
      const d = (await r.json()) as { files: StudentFile[]; error?: string };
      if (!r.ok) throw new Error(d.error);
      setUnused(d.files);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load unused files.");
    }
  }
  async function discard(id: string) {
    setBusy(true);
    onBusyChange(true);
    try {
      const r = await fetch(endpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const d = (await r.json()) as { error?: string };
      if (!r.ok) throw new Error(d.error);
      setUnused((list) => list?.filter((f) => f.id !== id) || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not discard upload.");
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  return (
    <fieldset disabled={disabled || busy} className="admission-fields">
      <section className="admission-section">
        <div className="section-heading">
          <div>
            <h3>Photograph & supporting documents</h3>
            <p>
              JPEG, PNG or WebP for photos/signatures (up to 2 MB). Supporting
              documents may also be PDF (up to 5 MB each).
            </p>
          </div>
        </div>
        <div className="admission-media-grid">
          {(["photo", "signature"] as const).map((type) => {
            const id = type === "photo" ? profile.photoId : profile.signatureId;
            return (
              <div className="student-upload" key={type}>
                <div className={"upload-preview " + type}>
                  {id ? (
                    <img
                      src={fileUrl(id)}
                      alt={
                        type === "photo"
                          ? `${subject} photograph preview`
                          : `${subject} signature preview`
                      }
                    />
                  ) : (
                    <Icon
                      name={type === "photo" ? "UserRound" : "PenLine"}
                      size={32}
                    />
                  )}
                </div>
                <label className="field">
                  <span>
                    {documentKinds[type]}{" "}
                    {type === "photo" && required ? "*" : "(optional)"}
                  </span>
                  <input
                    aria-label={documentKinds[type]}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(e) => {
                      void upload(e.target.files?.[0], type);
                      e.target.value = "";
                    }}
                  />
                </label>
                {id && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() =>
                      onChange(
                        {
                          ...profile,
                          [type === "photo" ? "photoId" : "signatureId"]: "",
                        },
                        files,
                      )
                    }
                  >
                    Remove {type}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="form-grid">
          <label className="field">
            <span>Supporting document category</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              disabled={busy}
            >
              {Object.entries(documentKinds)
                .filter(([k]) => !["photo", "signature"].includes(k))
                .map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            <span>Upload supporting document (optional)</span>
            <input
              aria-label="Supporting document"
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              disabled={busy || profile.documentIds.length >= 10}
              onChange={(e) => {
                void upload(e.target.files?.[0], kind);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <ul className="student-file-list">
          {profile.documentIds.map((id) => {
            const file = files.find((f) => f.id === id);
            return (
              <li key={id}>
                <span>
                  <a
                    href={fileUrl(id, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {file?.filename || "Supporting document"}
                  </a>
                  <small>
                    {documentKinds[file?.kind as keyof typeof documentKinds] ||
                      "Document"}
                  </small>
                </span>
                <button
                  type="button"
                  className="text-button danger-text"
                  disabled={busy}
                  onClick={() =>
                    onChange(
                      {
                        ...profile,
                        documentIds: profile.documentIds.filter(
                          (f) => f !== id,
                        ),
                      },
                      files,
                    )
                  }
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
        {busy && <p role="status">Processing file…</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <details className="unused-uploads">
          <summary>Reuse or discard unused uploads</summary>
          <p className="form-hint">
            If a form was cancelled, its uploads can be reused here. Files
            attach to the registration when it is saved.
          </p>
          <button
            type="button"
            className="btn secondary"
            onClick={unusedFiles}
            disabled={busy}
          >
            Load unused uploads
          </button>
          {unused && (
            <ul className="student-file-list">
              {unused
                .filter(
                  (f) =>
                    f.id !== profile.photoId &&
                    f.id !== profile.signatureId &&
                    !profile.documentIds.includes(f.id),
                )
                .map((f) => (
                  <li key={f.id}>
                    <span>
                      {f.filename}
                      <small>
                        {documentKinds[f.kind as keyof typeof documentKinds]}
                      </small>
                    </span>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn tiny"
                        disabled={busy}
                        onClick={() => attach(f)}
                      >
                        Use file
                      </button>
                      <button
                        type="button"
                        className="btn tiny danger-text"
                        disabled={busy}
                        onClick={() => discard(f.id)}
                      >
                        Discard upload
                      </button>
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </details>
      </section>
    </fieldset>
  );
}
