import { PrivateAttachments } from "@/features/files/PrivateAttachments";
import {
  documentKinds,
  type AdmissionProfile,
  type StudentFile,
} from "@/lib/admissions";
export function StudentAttachments(props: {
  profile: AdmissionProfile;
  files: StudentFile[];
  onChange: (profile: AdmissionProfile, files: StudentFile[]) => void;
  onBusyChange: (busy: boolean) => void;
  required: boolean;
  disabled?: boolean;
}) {
  return (
    <PrivateAttachments
      {...props}
      endpoint="/api/student-files"
      documentKinds={documentKinds}
      subject="Student"
    />
  );
}
