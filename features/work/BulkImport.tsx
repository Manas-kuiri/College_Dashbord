import { useState } from "react";
import type { User } from "@/lib/types";
import { api, csvDownload } from "@/lib/utils";
import { admissionSections, newAdmissionProfile } from "@/lib/admissions";
import { staffSections, newStaffProfile } from "@/lib/staff-registration";
type Row = Record<string, any>;
export function parseCSV(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '"') {
      if (quoted && input[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(value);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = "";
    } else value += c;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted value.");
  row.push(value);
  if (row.some(Boolean)) rows.push(row);
  return rows;
}
function flatten(object: Row, prefix = "", out: Row = {}): Row {
  for (const [key, value] of Object.entries(object)) {
    const path = prefix ? prefix + "." + key : key;
    if (value && typeof value === "object" && !Array.isArray(value))
      flatten(value, path, out);
    else out[path] = Array.isArray(value) ? JSON.stringify(value) : value;
  }
  return out;
}
export function registrationRows(cells: string[][]): Row[] {
  const [headers, ...data] = cells;
  if (!headers?.length || new Set(headers).size !== headers.length)
    throw new Error("Use a unique header for every column.");
  if (data.length > 20)
    throw new Error("Upload at most 20 registrations per batch.");
  return data
    .filter((r) => r.some(Boolean))
    .map((row, index) => {
      if (row.length > headers.length)
        throw new Error(`Row ${index + 2} has too many columns.`);
      const result: Row = {};
      headers.forEach((header, i) => {
        const keys = header
          .replace(/^\ufeff/, "")
          .trim()
          .split(".");
        if (
          keys.some(
            (k) =>
              !k ||
              ["__proto__", "prototype", "constructor"].includes(k) ||
              k.startsWith("$"),
          )
        )
          throw new Error("Invalid column name.");
        let target = result;
        keys.slice(0, -1).forEach((k) => {
          if (
            target[k] !== undefined &&
            (typeof target[k] !== "object" || Array.isArray(target[k]))
          )
            throw new Error("Conflicting column paths.");
          target = target[k] ??= {};
        });
        const key = keys.at(-1)!,
          value = row[i] ?? "";
        target[key] = [
          "sameAddress",
          "declaration",
          "complete",
          "current",
        ].includes(key)
          ? value.toLowerCase() === "true"
          : ["qualifications", "experience", "documentIds"].includes(key)
            ? JSON.parse(value || "[]")
            : value;
      });
      return result;
    });
}
function template(type: string) {
  const profile: Row =
    type === "students" ? newAdmissionProfile() : newStaffProfile();
  for (const section of type === "students" ? admissionSections : staffSections)
    for (const f of section.fields)
      if (profile.details[f.key] === undefined) profile.details[f.key] = "";
  return flatten(
    type === "students"
      ? {
          name: "",
          email: "",
          phone: "",
          guardian: "",
          roll: "",
          className: "",
          totalFee: "0",
          profile,
        }
      : {
          name: "",
          email: "",
          phone: "",
          role: "teacher",
          departmentId: "",
          profile,
        },
  );
}
export function BulkImport({
  user,
  onChanged,
}: {
  user: User;
  onChanged: () => Promise<void>;
}) {
  const [type, setType] = useState(
      user.role === "clerk" ? "students" : "staff",
    ),
    [rows, setRows] = useState<Row[]>([]),
    [preview, setPreview] = useState<Row | null>(null),
    [errors, setErrors] = useState<Row[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [credentials, setCredentials] = useState<Row[]>([]),
    [fileName, setFileName] = useState("");
  async function read(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setPreview(null);
    setErrors([]);
    setRows([]);
    setCredentials([]);
    try {
      if (file.size > 2 * 1024 * 1024)
        throw new Error("Use a spreadsheet smaller than 2 MB.");
      let cells: string[][];
      if (file.name.toLowerCase().endsWith(".xlsx")) {
        const ExcelJS = await import("exceljs");
        const book = new ExcelJS.Workbook();
        await book.xlsx.load(await file.arrayBuffer());
        const sheet = book.worksheets[0];
        if (!sheet || sheet.rowCount > 21 || sheet.columnCount > 150)
          throw new Error(
            "Use the first sheet with 1 header and at most 20 rows / 150 columns.",
          );
        cells = [];
        sheet.eachRow((r) => {
          const values: string[] = [];
          for (let i = 1; i <= sheet.columnCount; i++) {
            const v = r.getCell(i).value;
            if (v && typeof v === "object")
              throw new Error(
                "Use text cells only. Formulas, hyperlinks and Excel dates must be converted to text first.",
              );
            values.push(String(v ?? ""));
          }
          cells.push(values);
        });
      } else if (file.name.toLowerCase().endsWith(".csv"))
        cells = parseCSV(await file.text());
      else throw new Error("Choose a .csv or .xlsx file.");
      setRows(registrationRows(cells));
      setFileName(file.name);
      setMessage(
        "Check the rows, attach photographs, then preview validation.",
      );
    } catch (e: any) {
      setErrors([{ error: e.message }]);
    } finally {
      setBusy(false);
    }
  }
  async function photo(index: number, file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setPreview(null);
    try {
      const form = new FormData();
      form.set("kind", "photo");
      form.set("file", file);
      const response = await fetch(
        type === "students" ? "/api/student-files" : "/api/staff-files",
        { method: "POST", body: form },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setRows((current) =>
        current.map((r, i) =>
          i === index
            ? { ...r, profile: { ...r.profile, photoId: data.file.id } }
            : r,
        ),
      );
    } catch (e: any) {
      setErrors([{ row: index + 2, error: e.message }]);
    } finally {
      setBusy(false);
    }
  }
  async function validate() {
    setBusy(true);
    setErrors([]);
    try {
      const result = await api("/api/work", {
        module: "data-import",
        action: "preview-import",
        type,
        rows,
      });
      if (result.ok) {
        setPreview(result);
        setMessage(
          `${result.rowCount} rows validated. Review the table before committing.`,
        );
      } else {
        setPreview(null);
        setErrors(result.errors);
      }
    } catch (e: any) {
      setErrors([{ error: e.message }]);
    } finally {
      setBusy(false);
    }
  }
  async function commit() {
    if (!preview) return;
    setBusy(true);
    try {
      const result = await api("/api/work", {
        module: "data-import",
        action: "commit-import",
        type,
        rows,
        id: preview.id,
        version: preview.version,
      });
      setCredentials(result.credentials || []);
      setMessage(
        result.message ||
          "Registrations saved. Save the temporary credentials now; they are not stored in this browser.",
      );
      setRows([]);
      setPreview(null);
      await onChanged();
    } catch (e: any) {
      setErrors([{ error: e.message }]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="work-import">
      <h3>Import registrations</h3>
      <fieldset disabled={busy}>
        <div className="work-toolbar">
          <label>
            Registration type{" "}
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setRows([]);
                setPreview(null);
                setCredentials([]);
              }}
            >
              {user.role === "clerk" && (
                <option value="students">Students</option>
              )}
              <option value="staff">Teachers / staff</option>
            </select>
          </label>
          <button
            className="btn secondary"
            onClick={() =>
              csvDownload(`college-${type}-template`, [template(type)])
            }
          >
            Download CSV template
          </button>
          <label>
            Choose spreadsheet{" "}
            <input
              aria-label="Import spreadsheet"
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => void read(e.target.files?.[0])}
            />
          </label>
        </div>
        <details>
          <summary>How to fill the template</summary>
          <p>
            Fill every required field from the individual registration form. Use
            YYYY-MM-DD dates, exact option labels and true/false declarations.
            Nested columns describe the profile; qualification, experience and
            document-ID columns hold JSON arrays. Department ID is available in
            Departments; semester batch names must match exactly. Passwords are
            generated by the server.
          </p>
          <p>
            Do not place photographs in Excel. Attach each student's or
            employee's photo below. Supporting document IDs can be taken from
            uploads made in your own registration form. Office can import
            students; Office and Principal can submit staff for approval.
          </p>
        </details>
        {message && <p role="status">{message}</p>}
        {errors.length > 0 && (
          <div role="alert" className="work-alert">
            <ul>
              {errors.map((e, i) => (
                <li key={i}>
                  {e.row ? `Row ${e.row}: ` : ""}
                  {e.error}
                </li>
              ))}
            </ul>
          </div>
        )}
        {!!rows.length && (
          <div className="work-table-wrap">
            <table>
              <caption>
                {fileName} · {rows.length} rows
              </caption>
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Batch / role</th>
                  <th>Photo</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>{i + 2}</td>
                    <td>{r.name}</td>
                    <td>{r.email}</td>
                    <td>{r.className || r.role}</td>
                    <td>
                      {r.profile?.photoId ? (
                        <span>Uploaded</span>
                      ) : (
                        <input
                          aria-label={`Photo for row ${i + 2}`}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => void photo(i, e.target.files?.[0])}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!!rows.length && (
          <button className="btn secondary" onClick={validate}>
            Preview and validate
          </button>
        )}
        {preview && (
          <button className="btn primary" onClick={commit}>
            Commit {preview.rowCount} reviewed registrations
          </button>
        )}
        {!!credentials.length && (
          <div className="work-credentials">
            <strong>Temporary credentials — shown once</strong>
            <p>
              Give each person only their own login details. Staff can sign in
              after Principal approval; first-login password change is
              mandatory.
            </p>
            <button
              className="btn secondary"
              onClick={() =>
                csvDownload("college-private-login-slips", credentials)
              }
            >
              Save private login slips
            </button>
            <button
              className="btn secondary"
              onClick={() => setCredentials([])}
            >
              Clear credentials from screen
            </button>
          </div>
        )}
      </fieldset>
    </div>
  );
}
