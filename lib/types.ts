export type Role =
  | "admin"
  | "principal"
  | "student"
  | "teacher"
  | "hod"
  | "clerk"
  | "accountant"
  | "librarian"
  | "exam_officer";
export type AccountStatus = "pending" | "approved" | "rejected" | "suspended";
export interface StudentCredentials {
  loginId: string;
  password: string;
  studentName: string;
  admissionNumber: string;
  status: "approved";
}
export interface Department {
  id: string;
  name: string;
  code: string;
  type: "Academic" | "Office";
  classes: string[];
  subjects: string[];
  active: boolean;
}
export interface User {
  mustChangePassword?: boolean;
  mfaEnabled?: boolean;
  mfaSetupRequired?: boolean;
  id: string;
  name: string;
  email: string;
  loginId?: string | null;
  role: Role;
  studentId: string | null;
  status: AccountStatus;
  departmentId: string | null;
  departmentName: string;
  assignedClasses: string[];
  assignedSubjects: string[];
  phone: string;
}
export interface Student {
  login_id?: string | null;
  profile?: import("./admissions").AdmissionProfile;
  files?: import("./admissions").StudentFile[];
  id: string;
  name: string;
  class_name: string;
  roll: string;
  guardian: string;
  phone: string;
  email: string;
  total_fee: number;
  paid: number;
  status: string;
  created_at: string;
}
export interface Payment {
  refunded_amount?: number;
  transaction_reference?: string;
  created_by_name?: string;
  created_at?: string;
  voided_by_name?: string;
  voided_at?: string;
  id: string;
  student_id: string;
  amount: number;
  method: string;
  date: string;
  note: string;
  voided: number;
  void_reason?: string;
  student_name?: string;
}
export interface SchoolRecord {
  id: string;
  kind: string;
  data: Record<string, string | number>;
  created_at: string;
}
export interface Attendance {
  id: string;
  student_id: string;
  date: string;
  status: string;
  class_name?: string;
  updated_by?: string;
  updated_by_name?: string;
  updated_at?: string;
}
export interface SchoolData {
  departments?: Department[];
  classOptions?: string[];
  faculty?: { id: string; name: string }[];
  students: Student[];
  payments: Payment[];
  records: SchoolRecord[];
  attendance: Attendance[];
  team?: Pick<User, "id" | "name" | "email" | "role">[];
}
export interface Field {
  key: string;
  label: string;
  type?:
    | "text"
    | "number"
    | "date"
    | "email"
    | "tel"
    | "textarea"
    | "select"
    | "password";
  options?: string[];
  required?: boolean;
  minLength?: number;
  min?: number;
  max?: number;
}
export interface Module {
  title: string;
  singular: string;
  description: string;
  fields: Field[];
  columns: string[];
}
