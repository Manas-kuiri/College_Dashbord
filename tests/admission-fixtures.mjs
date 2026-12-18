export const photoBytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5S8AAAAASUVORK5CYII=",
  "base64",
);
export function admissionProfile(photoId) {
  const address = {
    line1: "12 College Road",
    line2: "",
    city: "Raghunathpur",
    postOffice: "Raghunathpur",
    policeStation: "Raghunathpur",
    district: "Purulia",
    state: "West Bengal",
    postalCode: "723133",
    country: "India",
  };
  return {
    complete: true,
    details: {
      dob: "2006-05-12",
      gender: "Female",
      nationality: "Indian",
      mobile: "9876543210",
      guardianRelation: "Mother",
      emergencyName: "Test Guardian",
      emergencyRelation: "Mother",
      emergencyPhone: "9876543211",
      admissionDate: new Date().toISOString().slice(0, 10),
      admissionMode: "Regular",
    },
    presentAddress: address,
    permanentAddress: { ...address },
    sameAddress: true,
    qualifications: [
      {
        level: "Higher secondary (12th)",
        institution: "Example Test School",
        board: "Example Board",
        year: "2025",
        roll: "TEST-HS-001",
        subjects: "Science",
        grading: "Percentage",
        score: "82",
        maximum: "100",
      },
    ],
    photoId,
    signatureId: "",
    documentIds: [],
    declaration: true,
  };
}
export function fileUploader(testFetch) {
  return async (
    cookie,
    kind = "photo",
    bytes = photoBytes,
    filename = "student.png",
    type = "image/png",
    extraHeaders = {},
  ) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", new Blob([bytes], { type }), filename);
    const encoded = new Request("http://localhost/api/student-files", {
      method: "POST",
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
      body: form,
    });
    const response = await testFetch(encoded.url, {
      method: "POST",
      headers: encoded.headers,
      body: await encoded.arrayBuffer(),
    });
    return { status: response.status, data: await response.json() };
  };
}
