import type { Field, Role, AccountStatus } from "./types";
import { newAddress, type Address, type StudentFile } from "./admissions";

export const staffRoles: Role[] = [
  "teacher",
  "hod",
  "clerk",
  "accountant",
  "librarian",
  "exam_officer",
];
export const canRegisterStaff = (role: Role) =>
  role === "principal" || role === "clerk";
export const staffDocumentKinds: Record<string, string> = {
  photo: "Staff photograph",
  signature: "Staff signature",
  qualification: "Qualification / eligibility certificate",
  experience: "Experience / relieving certificate",
  appointment: "Appointment / joining letter",
  identity: "Identity proof",
  address: "Address proof",
  bank: "Bank proof",
  other: "Other supporting document",
};
export interface StaffQualification {
  level: string;
  institution: string;
  university: string;
  subject: string;
  year: string;
  grade: string;
}
export interface StaffExperience {
  employer: string;
  designation: string;
  from: string;
  to: string;
  current: boolean;
  duties: string;
}
export interface StaffRegistrationProfile {
  version: 1;
  details: Record<string, string>;
  presentAddress: Address;
  permanentAddress: Address;
  sameAddress: boolean;
  qualifications: StaffQualification[];
  experience: StaffExperience[];
  photoId: string;
  signatureId: string;
  documentIds: string[];
  declaration: boolean;
}
export interface StaffSummary {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: AccountStatus;
  employeeNumber: string;
  departmentId: string | null;
  departmentName: string;
  designation: string;
  registeredAt: string;
  joiningDate: string;
  reviewNote: string;
  removedAt: string | null;
  removalReason: string;
  hasProfile: boolean;
  canEdit: boolean;
  canRemove: boolean;
}
export interface StaffDetail extends StaffSummary {
  profile: StaffRegistrationProfile | null;
  files: StudentFile[];
  revision: number;
  submittedBy: string;
  submittedByName: string;
  reviewedByName: string;
  reviewedAt: string;
}
const field = (
  key: string,
  label: string,
  required = false,
  type: Field["type"] = "text",
  options?: string[],
): Field => ({ key, label, required, type, options });
export const staffSections: {
  title: string;
  fields: Field[];
  academicOnly?: boolean;
  officeOnly?: boolean;
}[] = [
  {
    title: "Personal & contact information",
    fields: [
      field("dob", "Date of birth", true, "date"),
      field("gender", "Gender", false, "select", [
        "Female",
        "Male",
        "Other",
        "Prefer not to say",
      ]),
      field("nationality", "Nationality", true),
      field("alternatePhone", "Alternate phone", false, "tel"),
      field("fatherName", "Father’s name"),
      field("motherName", "Mother’s name"),
      field("spouseName", "Spouse’s name"),
      field("languages", "Languages known"),
      field("bloodGroup", "Blood group", false, "select", [
        "Unknown",
        "A+",
        "A-",
        "B+",
        "B-",
        "AB+",
        "AB-",
        "O+",
        "O-",
      ]),
      field(
        "accommodation",
        "Accessibility / emergency medical needs",
        false,
        "textarea",
      ),
    ],
  },
  {
    title: "Emergency contact",
    fields: [
      field("emergencyName", "Emergency contact name", true),
      field("emergencyRelation", "Relationship", true),
      field("emergencyPhone", "Emergency contact phone", true, "tel"),
    ],
  },
  {
    title: "Appointment & joining details",
    fields: [
      field("designation", "Designation / post", true),
      field("employmentType", "Appointment type", true, "select", [
        "Permanent",
        "Contractual",
        "Guest faculty",
        "Part-time",
        "Temporary",
        "Visiting faculty",
      ]),
      field("joiningDate", "Proposed joining date", true, "date"),
      field("appointmentDate", "Appointment letter date", false, "date"),
      field("appointmentReference", "Appointment / selection reference"),
      field("reportingTo", "Reporting officer / section"),
      field("workLocation", "Office / room / work location"),
      field("responsibilities", "Responsibilities", false, "textarea"),
    ],
  },
  {
    title: "Teaching & research",
    academicOnly: true,
    fields: [
      field("specialization", "Teaching subject / specialization", true),
      field("eligibility", "NET / SET / other eligibility details"),
      field("researchAreas", "Research interests"),
      field(
        "publications",
        "Publications / academic achievements",
        false,
        "textarea",
      ),
      field("academicProfile", "Academic profile / ORCID URL"),
    ],
  },
  {
    title: "Office & professional skills",
    officeOnly: true,
    fields: [
      field("computerSkills", "Computer / office software skills"),
      field("typingLanguages", "Typing languages and speed"),
      field("certifications", "Professional certifications"),
      field(
        "administrativeExperience",
        "Administrative / accounts / library skills",
        false,
        "textarea",
      ),
    ],
  },
  {
    title: "Payroll details (optional)",
    fields: [
      field("monthlySalary", "Agreed monthly salary (₹)", false, "number"),
      field("pan", "PAN (if required for payroll)"),
      field("bankHolder", "Bank account holder"),
      field("bankName", "Bank name"),
      field("bankBranch", "Bank branch"),
      field("bankAccount", "Bank account number"),
      field("ifsc", "IFSC"),
      field("uan", "PF / UAN reference"),
      field("esi", "ESI reference"),
    ],
  },
  {
    title: "Office verification notes",
    fields: [
      field("identityReference", "Identity proof type / reference (optional)"),
      field("remarks", "Registration remarks", false, "textarea"),
    ],
  },
];
export const staffQualificationFields: Field[] = [
  field("level", "Qualification", true, "select", [
    "Secondary",
    "Higher secondary",
    "Diploma",
    "Undergraduate degree",
    "Postgraduate degree",
    "Doctorate",
    "Professional qualification",
    "Other",
  ]),
  field("institution", "Institution", true),
  field("university", "Board / university / awarding body", true),
  field("subject", "Subject / discipline", true),
  field("year", "Passing year", true, "number"),
  field("grade", "Grade / percentage / CGPA"),
];
export const newStaffQualification = (): StaffQualification => ({
  level: "Undergraduate degree",
  institution: "",
  university: "",
  subject: "",
  year: "",
  grade: "",
});
export const newStaffExperience = (): StaffExperience => ({
  employer: "",
  designation: "",
  from: "",
  to: "",
  current: false,
  duties: "",
});
export const newStaffProfile = (): StaffRegistrationProfile => ({
  version: 1,
  details: {
    nationality: "Indian",
    employmentType: "Permanent",
    joiningDate: "",
  },
  presentAddress: newAddress(),
  permanentAddress: newAddress(),
  sameAddress: true,
  qualifications: [newStaffQualification()],
  experience: [],
  photoId: "",
  signatureId: "",
  documentIds: [],
  declaration: false,
});
export const staffFileIds = (
  profile: Pick<
    StaffRegistrationProfile,
    "photoId" | "signatureId" | "documentIds"
  >,
) =>
  [profile.photoId, profile.signatureId, ...profile.documentIds].filter(
    Boolean,
  );
export const staffFileUrl = (id: string, download = false) =>
  `/api/staff-files?id=${encodeURIComponent(id)}${download ? "&download=1" : ""}`;
