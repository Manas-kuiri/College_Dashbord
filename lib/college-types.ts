import type { Role } from "./types";

export interface CollegeRequest {
  id: string;
  owner_id: string;
  owner_name: string;
  owner_role: Role;
  type: string;
  title: string;
  details: string;
  reference_id: string;
  from_date: string;
  to_date: string;
  status: string;
  response: string;
  reviewActions: string[];
  created_at: string;
  updated_at: string;
}
export interface CourseworkSubmission {
  id: string;
  assignment_id: string;
  student_id: string;
  student_name: string;
  title: string;
  className: string;
  subject: string;
  maxScore: number;
  answer: string;
  link: string;
  score: number | null;
  feedback: string;
  submitted_at: string;
  canGrade: boolean;
}
export interface BookLoan {
  id: string;
  book_id: string;
  book_title: string;
  borrower_id: string;
  borrower_name: string;
  issued_at: string;
  due_date: string;
  returned_at: string | null;
}
export interface CampusAllocation {
  id: string;
  kind: "hostel" | "transport";
  resource_id: string;
  resource_name: string;
  student_id: string;
  student_name: string;
  class_name: string;
  start_date: string;
  released_at: string | null;
}
export interface CollegeData {
  requests: CollegeRequest[];
  submissions: CourseworkSubmission[];
  loans: BookLoan[];
  allocations: CampusAllocation[];
  borrowers: { id: string; name: string; role: Role }[];
  activity: {
    id: string;
    action: string;
    actor_name: string | null;
    created_at: string;
  }[];
}
