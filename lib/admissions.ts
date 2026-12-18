import type { Field } from "./types";

export interface Address {
  line1: string;
  line2: string;
  city: string;
  postOffice: string;
  policeStation: string;
  district: string;
  state: string;
  postalCode: string;
  country: string;
}
export interface Qualification {
  level: string;
  institution: string;
  board: string;
  year: string;
  roll: string;
  subjects: string;
  grading: string;
  score: string;
  maximum: string;
}
export interface AdmissionProfile {
  complete: boolean;
  details: Record<string, string>;
  presentAddress: Address;
  permanentAddress: Address;
  sameAddress: boolean;
  qualifications: Qualification[];
  photoId: string;
  signatureId: string;
  documentIds: string[];
  declaration: boolean;
}
export interface StudentFile {
  id: string;
  kind: string;
  filename: string;
  mime_type: string;
  size: number;
}
const field = (
  key: string,
  label: string,
  required = false,
  type: Field["type"] = "text",
  options?: string[],
): Field => ({ key, label, required, type, options });
export const admissionSections = [
  {
    title: "Personal information",
    fields: [
      field("dob", "Date of birth", true, "date"),
      field("gender", "Gender", true, "select", [
        "Female",
        "Male",
        "Other",
        "Prefer not to say",
      ]),
      field("nationality", "Nationality", true),
      field("motherTongue", "Mother tongue"),
      field("category", "Social / reservation category", false, "select", [
        "General",
        "SC",
        "ST",
        "OBC-A",
        "OBC-B",
        "EWS",
        "Other",
        "Prefer not to say",
      ]),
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
        "disability",
        "Disability / accommodation needs",
        false,
        "textarea",
      ),
      field(
        "medicalNotes",
        "Allergies / emergency medical information",
        false,
        "textarea",
      ),
    ],
  },
  {
    title: "Student contact",
    fields: [
      field("mobile", "Student mobile", true, "tel"),
      field("alternateMobile", "Alternate mobile", false, "tel"),
    ],
  },
  {
    title: "Family & emergency contact",
    fields: [
      field("fatherName", "Father’s name"),
      field("motherName", "Mother’s name"),
      field("guardianRelation", "Guardian relationship", true, "select", [
        "Father",
        "Mother",
        "Legal guardian",
        "Other",
      ]),
      field("guardianOccupation", "Guardian occupation"),
      field("guardianEmail", "Guardian email", false, "email"),
      field("emergencyName", "Emergency contact name", true),
      field("emergencyRelation", "Emergency contact relationship", true),
      field("emergencyPhone", "Emergency contact mobile", true, "tel"),
    ],
  },
  {
    title: "Admission particulars",
    fields: [
      field("admissionDate", "Admission date", true, "date"),
      field("admissionMode", "Admission mode", true, "select", [
        "Regular",
        "Lateral entry",
        "Transfer / migration",
      ]),
      field("applicationNumber", "Application / counselling number"),
      field("universityNumber", "University registration number"),
      field("abcId", "ABC / APAAR ID (if issued)"),
      field("domicile", "Domicile state"),
      field("scholarship", "Scholarship scheme (if any)"),
      field("remarks", "Office remarks", false, "textarea"),
    ],
  },
];
export const addressFields: Field[] = [
  field("line1", "House / street / village", true),
  field("line2", "Address line 2"),
  field("city", "Town / city / village", true),
  field("postOffice", "Post office"),
  field("policeStation", "Police station"),
  field("district", "District", true),
  field("state", "State / region", true),
  field("postalCode", "PIN / postal code", true),
  field("country", "Country", true),
];
export const qualificationFields: Field[] = [
  field("level", "Qualification", true, "select", [
    "Secondary (10th)",
    "Higher secondary (12th)",
    "Diploma",
    "Undergraduate degree",
    "Postgraduate degree",
    "Other",
  ]),
  field("institution", "School / institution", true),
  field("board", "Board / university", true),
  field("year", "Passing year", true, "number"),
  field("roll", "Exam roll / registration number", true),
  field("subjects", "Subjects / stream"),
  field("grading", "Grading system", true, "select", ["Percentage", "CGPA"]),
  field("score", "Percentage / CGPA obtained", true, "number"),
  field("maximum", "Maximum scale", true, "number"),
];
export const documentKinds = {
  photo: "Student photograph",
  signature: "Student signature",
  marksheet: "Marksheet / qualification certificate",
  identity: "Identity proof",
  address: "Address proof",
  transfer: "Transfer / migration certificate",
  category: "Category / scholarship certificate",
  other: "Other supporting document",
};
export const newAddress = (): Address => ({
  line1: "",
  line2: "",
  city: "",
  postOffice: "",
  policeStation: "",
  district: "",
  state: "",
  postalCode: "",
  country: "India",
});
export const newQualification = (): Qualification => ({
  level: "Higher secondary (12th)",
  institution: "",
  board: "",
  year: "",
  roll: "",
  subjects: "",
  grading: "Percentage",
  score: "",
  maximum: "100",
});
export const newAdmissionProfile = (): AdmissionProfile => ({
  complete: false,
  details: {
    nationality: "Indian",
    admissionMode: "Regular",
    admissionDate: new Date().toISOString().slice(0, 10),
  },
  presentAddress: newAddress(),
  permanentAddress: newAddress(),
  sameAddress: true,
  qualifications: [newQualification()],
  photoId: "",
  signatureId: "",
  documentIds: [],
  declaration: false,
});
export const studentFileUrl = (id: string, download = false) =>
  `/api/student-files?id=${encodeURIComponent(id)}${download ? "&download=1" : ""}`;
export const profileFileIds = (p: Partial<AdmissionProfile>) =>
  [p.photoId, p.signatureId, ...(p.documentIds || [])].filter(
    (id): id is string => !!id,
  );
