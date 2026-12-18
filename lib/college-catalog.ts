// Department names follow the college's published directory. Programme durations
// below are editable starter settings, not a claim about the current syllabus.
export const departmentDirectoryUrl =
  "https://raghunathpurcollege.ac.in/en?homelink=98670567&linktitle=Departments";
export const collegeDepartments = [
  { name: "Bengali", code: "BEN" },
  { name: "English", code: "ENG" },
  { name: "Sanskrit", code: "SAN" },
  { name: "History", code: "HIS" },
  { name: "Geography", code: "GEO" },
  { name: "Political Science", code: "POL" },
  { name: "Philosophy", code: "PHI" },
  { name: "Economics", code: "ECO" },
  { name: "Sociology", code: "SOC" },
  { name: "Music", code: "MUS" },
  { name: "Physical Education", code: "PED" },
  { name: "Commerce", code: "COM" },
  { name: "Mathematics", code: "MAT" },
  { name: "Physics", code: "PHY" },
  { name: "Chemistry", code: "CHE" },
  { name: "Botany", code: "BOT" },
  { name: "Zoology", code: "ZOO" },
  { name: "Environmental Studies (ENVS)", code: "ENV" },
  { name: "Computer Applications (BCA)", code: "BCA" },
] as const;

export function isSchoolClass(value: string) {
  return (
    /^(?:(?:pre[- ]?)?nursery|[lu]\.?k\.?g\.?|kindergarten|(?:class|grade|std\.?|standard)\s*(?:[1-9]|1[0-2]|[ivx]+)(?:\s*[-–/]\s*(?:[1-9]|1[0-2]|[ivx]+))?)(?:\s*[-–/]?\s*(?:section\s*)?[a-z])?$/i.test(
      value.trim(),
    ) || /^(?:[1-9]|1[0-2])(?:\s*[-–/]\s*(?:[1-9]|1[0-2]))?$/.test(value.trim())
  );
}
