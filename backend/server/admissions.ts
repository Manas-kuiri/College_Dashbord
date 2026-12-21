import { database } from "@/backend/db";
import { ApiError } from "./security";
import {
  admissionSections,
  addressFields,
  qualificationFields,
  profileFileIds,
  type AdmissionProfile,
  type Address,
  type Qualification,
} from "@/lib/admissions";
import type { Field, User } from "@/lib/types";

const clean = (v: unknown, max = 200) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
function validField(f: Field, value: unknown, required: boolean) {
  const s = clean(value, f.type === "textarea" ? 5000 : 200);
  if (!s) {
    if (required && f.required) throw new ApiError(`${f.label} is required.`);
    return "";
  }
  if (f.options && !f.options.includes(s))
    throw new ApiError(`Choose a valid ${f.label.toLowerCase()}.`);
  if (
    f.type === "date" &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(s) ||
      Number.isNaN(Date.parse(s)) ||
      new Date(s).toISOString().slice(0, 10) !== s ||
      s > new Date().toISOString().slice(0, 10) ||
      s < "1900-01-01")
  )
    throw new ApiError(`${f.label} must be a valid date, not in the future.`);
  if (
    f.type === "tel" &&
    (!/^\+?[\d\s()-]{7,20}$/.test(s) ||
      s.replace(/\D/g, "").length < 7 ||
      s.replace(/\D/g, "").length > 15)
  )
    throw new ApiError(`Enter a valid ${f.label.toLowerCase()}.`);
  if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    throw new ApiError(`Enter a valid ${f.label.toLowerCase()}.`);
  return s;
}
export async function validateAdmission(
  input: unknown,
  previous: Partial<AdmissionProfile> | undefined,
  user: User,
  studentId: string,
  isNew: boolean,
  guardianPhone: string,
) {
  validField(
    { key: "phone", label: "Guardian phone", type: "tel", required: true },
    guardianPhone,
    isNew || previous?.complete === true,
  );
  if (!input || typeof input !== "object") {
    if (isNew)
      throw new ApiError(
        "Complete the student registration details and upload a photograph.",
      );
    return null;
  }
  const p = input as Record<string, any>,
    required = isNew || previous?.complete === true;
  const details = Object.fromEntries(
    admissionSections
      .flatMap((s) => s.fields)
      .map((f) => [f.key, validField(f, p.details?.[f.key], required)]),
  );
  if (details.abcId && !/^\d{12}$/.test(details.abcId))
    throw new ApiError(
      "ABC / APAAR ID must contain 12 digits, or leave it blank.",
    );
  if (
    details.admissionDate &&
    details.dob &&
    details.admissionDate < details.dob
  )
    throw new ApiError("Admission date must follow the date of birth.");
  const address = (a: any): Address => {
    const out = Object.fromEntries(
      addressFields.map((f) => [f.key, validField(f, a?.[f.key], required)]),
    ) as unknown as Address;
    if (
      out.postalCode &&
      (out.country.toLowerCase() === "india"
        ? !/^[1-9]\d{5}$/.test(out.postalCode)
        : !/^[a-z0-9][a-z0-9 -]{1,11}$/i.test(out.postalCode))
    )
      throw new ApiError(
        "Enter a valid PIN / postal code (6 digits for India).",
      );
    return out;
  };
  const presentAddress = address(p.presentAddress),
    sameAddress = p.sameAddress === true,
    permanentAddress = sameAddress
      ? { ...presentAddress }
      : address(p.permanentAddress);
  if (
    !Array.isArray(p.qualifications) ||
    p.qualifications.length > 4 ||
    (required && !p.qualifications.length)
  )
    throw new ApiError("Add between one and four academic qualifications.");
  const qualifications = p.qualifications
    .filter(
      (q: any) =>
        required ||
        [q?.institution, q?.board, q?.year, q?.roll, q?.score].some(Boolean),
    )
    .map((q: any) => {
      const out = Object.fromEntries(
        qualificationFields.map((f) => [
          f.key,
          validField(f, q?.[f.key], required),
        ]),
      ) as unknown as Qualification;
      if (
        out.year &&
        (!/^\d{4}$/.test(out.year) ||
          Number(out.year) < 1950 ||
          Number(out.year) > new Date().getUTCFullYear())
      )
        throw new ApiError("Enter a valid qualification passing year.");
      if (out.score || out.maximum) {
        const n = Number(out.score),
          m = Number(out.maximum);
        if (
          !out.score ||
          !out.maximum ||
          !Number.isFinite(n) ||
          !Number.isFinite(m) ||
          n < 0 ||
          m <= 0 ||
          n > m ||
          (out.grading === "Percentage" && m !== 100) ||
          (out.grading === "CGPA" && m > 10)
        )
          throw new ApiError(
            "Enter a valid score within the grading scale (percentage out of 100; CGPA up to 10).",
          );
      }
      return out;
    });
  if (!Array.isArray(p.documentIds) || p.documentIds.length > 10)
    throw new ApiError("Attach at most 10 supporting documents.");
  const photoId = clean(p.photoId),
    signatureId = clean(p.signatureId),
    documentIds = [
      ...new Set<string>(p.documentIds.map((id: unknown) => clean(id))),
    ];
  if (required && !photoId)
    throw new ApiError("Upload the student photograph.");
  if (required && p.declaration !== true)
    throw new ApiError("Confirm that the registration details were checked.");
  const profile: AdmissionProfile = {
    complete: required,
    details,
    presentAddress,
    permanentAddress,
    sameAddress,
    qualifications,
    photoId,
    signatureId,
    documentIds,
    declaration: p.declaration === true,
  };
  const ids = profileFileIds(profile);
  if (new Set(ids).size !== ids.length)
    throw new ApiError(
      "Use a separate file for each photograph, signature or document.",
    );
  for (const id of ids) {
    const file = await database().first<{
      student_id: string | null;
      uploaded_by: string;
      kind: string;
    }>(
      "student_files",
      { id: id },
      { projection: { student_id: 1, uploaded_by: 1, kind: 1 } },
    );
    if (
      !file ||
      (file.student_id !== studentId &&
        (file.student_id !== null || file.uploaded_by !== user.id))
    )
      throw new ApiError(
        "A selected upload is unavailable or belongs to another student. Upload it again.",
        403,
      );
    if (
      (id === photoId && file.kind !== "photo") ||
      (id === signatureId && file.kind !== "signature") ||
      (documentIds.includes(id) && ["photo", "signature"].includes(file.kind))
    )
      throw new ApiError(
        "The uploaded file does not match its document category.",
      );
  }
  const hasFields =
    admissionSections.every((s) =>
      s.fields.every((f) => !f.required || details[f.key]),
    ) &&
    addressFields.every(
      (f) =>
        !f.required ||
        (presentAddress[f.key as keyof Address] &&
          permanentAddress[f.key as keyof Address]),
    ) &&
    qualifications.length > 0 &&
    qualifications.every((q: Qualification) =>
      qualificationFields.every(
        (f) => !f.required || q[f.key as keyof Qualification],
      ),
    );
  profile.complete = !!(
    hasFields &&
    photoId &&
    guardianPhone &&
    profile.declaration
  );
  return profile;
}
export async function attachAdmissionFiles(
  profile: AdmissionProfile,
  id: string,
) {
  for (const fileId of profileFileIds(profile)) {
    const count = await database().update(
      "student_files",
      { id: fileId, $or: [{ student_id: null }, { student_id: id }] },
      { student_id: id },
    );
    if (!count)
      throw new ApiError(
        "A selected upload has changed. Reload the form.",
        409,
      );
  }
}
