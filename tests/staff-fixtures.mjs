import { admissionProfile, photoBytes } from "./admission-fixtures.mjs";
export function staffProfile(photoId) {
  const address = admissionProfile("").presentAddress;
  return {
    version: 1,
    details: {
      dob: "1990-05-12",
      nationality: "Indian",
      emergencyName: "Test Contact",
      emergencyRelation: "Sibling",
      emergencyPhone: "9876543211",
      designation: "Assistant Professor",
      employmentType: "Permanent",
      joiningDate: new Date().toISOString().slice(0, 10),
      specialization: "Computer Applications",
      computerSkills: "Office software",
      bankAccount: "123456789012",
      pan: "ABCDE1234F",
    },
    presentAddress: address,
    permanentAddress: { ...address },
    sameAddress: true,
    qualifications: [
      {
        level: "Postgraduate degree",
        institution: "Test Institution",
        university: "Test University",
        subject: "Computer Applications",
        year: "2014",
        grade: "First class",
      },
    ],
    experience: [],
    photoId,
    signatureId: "",
    documentIds: [],
    declaration: true,
  };
}
export async function uploadStaff(
  testFetch,
  cookie,
  kind = "photo",
  bytes = photoBytes,
  name = "staff.png",
  type = "image/png",
) {
  const form = new FormData();
  form.set("kind", kind);
  form.set("file", new Blob([bytes], { type }), name);
  const response = await testFetch("http://localhost:5173/api/staff-files", {
    method: "POST",
    headers: { Cookie: cookie, Origin: "http://localhost:5173" },
    body: form,
  });
  return { status: response.status, data: await response.json() };
}
