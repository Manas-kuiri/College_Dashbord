import { addressFields, type Address } from "@/lib/admissions";
import {
  staffSections,
  staffQualificationFields,
  type StaffRegistrationProfile,
} from "@/lib/staff-registration";
import type { Field, Role } from "@/lib/types";
import { ApiError } from "./security";

export function staffText(
  value: unknown,
  label: string,
  required = false,
  maximum = 200,
) {
  if (value != null && typeof value !== "string" && typeof value !== "number")
    throw new ApiError(`Enter valid ${label.toLowerCase()}.`);
  const text = String(value ?? "").trim();
  if ((required && !text) || text.length > maximum)
    throw new ApiError(
      `${label} ${required && !text ? "is required" : `must be at most ${maximum} characters`}.`,
    );
  return text;
}
export function staffDate(value: unknown, label: string, required = false) {
  const date = staffText(value, label, required, 10);
  if (
    date &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Number.isNaN(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date)
  )
    throw new ApiError(`Enter a valid ${label.toLowerCase()}.`);
  return date;
}
export function staffPhone(value: unknown, label: string, required = false) {
  const phone = staffText(value, label, required, 30);
  if (
    phone &&
    (!/^[+\d() -]+$/.test(phone) ||
      phone.replace(/\D/g, "").length < 7 ||
      phone.replace(/\D/g, "").length > 15)
  )
    throw new ApiError(`Enter a valid ${label.toLowerCase()}.`);
  return phone;
}
function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new ApiError(`${label} is required.`);
  return value as Record<string, unknown>;
}
function fields(raw: Record<string, unknown>, definitions: Field[]) {
  return Object.fromEntries(
    definitions.map((field) => {
      let value = staffText(
        raw[field.key],
        field.label,
        field.required,
        field.type === "textarea" ? 3000 : 200,
      );
      if (field.type === "date")
        value = staffDate(value, field.label, field.required);
      if (field.type === "tel")
        value = staffPhone(value, field.label, field.required);
      if (value && field.options && !field.options.includes(value))
        throw new ApiError(`Choose a valid ${field.label.toLowerCase()}.`);
      return [field.key, value];
    }),
  );
}
function address(value: unknown): Address {
  const result = fields(
    object(value, "Address"),
    addressFields,
  ) as unknown as Address;
  if (
    result.country.toLowerCase() === "india" &&
    !/^[1-9]\d{5}$/.test(result.postalCode)
  )
    throw new ApiError("Enter a six-digit Indian PIN code.");
  return result;
}
export function validateStaffProfile(
  value: unknown,
  role: Role,
): StaffRegistrationProfile {
  const raw = object(value, "Complete staff registration form"),
    academic = ["teacher", "hod"].includes(role);
  const definitions = staffSections
    .filter(
      (section) =>
        (!section.academicOnly || academic) &&
        (!section.officeOnly || !academic),
    )
    .flatMap((section) => section.fields);
  const details = fields(
    object(raw.details, "Personal and employment details"),
    definitions,
  );
  const today = new Date().toISOString().slice(0, 10);
  if (details.dob < "1900-01-01" || details.dob >= today)
    throw new ApiError("Enter a past date of birth.");
  if (
    details.joiningDate <= details.dob ||
    (details.appointmentDate && details.appointmentDate <= details.dob)
  )
    throw new ApiError(
      "Joining and appointment dates must follow the date of birth.",
    );
  if (
    details.monthlySalary &&
    (!/^\d{1,8}(\.\d{1,2})?$/.test(details.monthlySalary) ||
      Number(details.monthlySalary) > 10000000)
  )
    throw new ApiError(
      "Enter a valid monthly salary with at most two decimal places.",
    );
  if (details.academicProfile) {
    try {
      const url = new URL(details.academicProfile);
      if (!["https:", "http:"].includes(url.protocol)) throw new Error();
    } catch {
      throw new ApiError("Use an http or https academic profile URL.");
    }
  }
  if (
    details.bankAccount &&
    !/^\d{6,24}$/.test(details.bankAccount.replace(/\s/g, ""))
  )
    throw new ApiError("Enter a valid bank account number (6–24 digits).");
  details.bankAccount = details.bankAccount?.replace(/\s/g, "") || "";
  details.pan = details.pan?.toUpperCase() || "";
  details.ifsc = details.ifsc?.toUpperCase() || "";
  if (details.pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(details.pan))
    throw new ApiError("Enter a valid PAN or leave it blank.");
  if (details.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(details.ifsc))
    throw new ApiError("Enter a valid IFSC or leave it blank.");
  const presentAddress = address(raw.presentAddress),
    sameAddress = raw.sameAddress === true;
  const permanentAddress = sameAddress
    ? { ...presentAddress }
    : address(raw.permanentAddress);
  if (
    !Array.isArray(raw.qualifications) ||
    !raw.qualifications.length ||
    raw.qualifications.length > 8
  )
    throw new ApiError("Add 1–8 completed qualifications.");
  const qualifications = raw.qualifications.map((item) => {
    const qualification = fields(
      object(item, "Qualification"),
      staffQualificationFields,
    );
    if (
      !/^\d{4}$/.test(qualification.year) ||
      Number(qualification.year) < 1950 ||
      Number(qualification.year) > new Date().getUTCFullYear()
    )
      throw new ApiError(
        "Enter a valid passing year for a completed qualification.",
      );
    return qualification as unknown as StaffRegistrationProfile["qualifications"][number];
  });
  if (!Array.isArray(raw.experience) || raw.experience.length > 10)
    throw new ApiError("Add at most 10 previous employment entries.");
  const experience = raw.experience.map((value) => {
    const item = object(value, "Experience"),
      current = item.current === true;
    const from = staffDate(item.from, "Employment start date", true),
      to = current ? "" : staffDate(item.to, "Employment end date", true);
    if (
      from <= details.dob ||
      from > today ||
      (to && (to < from || to > today))
    )
      throw new ApiError("Check the dates in previous employment.");
    return {
      employer: staffText(item.employer, "Employer", true),
      designation: staffText(item.designation, "Previous designation", true),
      from,
      to,
      current,
      duties: staffText(item.duties, "Previous responsibilities", false, 2000),
    };
  });
  const photoId = staffText(raw.photoId, "Staff photograph", true, 100),
    signatureId = staffText(raw.signatureId, "Signature", false, 100);
  if (
    !Array.isArray(raw.documentIds) ||
    raw.documentIds.length > 10 ||
    raw.documentIds.some(
      (id) => typeof id !== "string" || !id || id.length > 100,
    )
  )
    throw new ApiError("Attach at most 10 valid supporting documents.");
  const documentIds = [...new Set(raw.documentIds as string[])];
  if (
    new Set([photoId, ...(signatureId ? [signatureId] : []), ...documentIds])
      .size !==
    1 + (signatureId ? 1 : 0) + documentIds.length
  )
    throw new ApiError("A file cannot fill two document categories.");
  if (raw.declaration !== true)
    throw new ApiError(
      "Confirm that the registration information and documents have been checked.",
    );
  return {
    version: 1,
    details,
    presentAddress,
    permanentAddress,
    sameAddress,
    qualifications,
    experience,
    photoId,
    signatureId,
    documentIds,
    declaration: true,
  };
}
