export const collegeBranding = {
  name: "Raghunathpur College",
  location: "Purulia, West Bengal",
  established: "1961",
  website: "https://raghunathpurcollege.ac.in/",
  logo: "/branding/raghunathpur-college-logo.png",
  campus: "/branding/raghunathpur-college-campus.png",
  campusAlt:
    "A view of Raghunathpur College's garden, statue and surrounding campus grounds",
} as const;

export const campusPhotos = [
  {
    id: "campus",
    label: "Campus garden",
    src: collegeBranding.campus,
    alt: collegeBranding.campusAlt,
    position: "center 48%",
  },
  {
    id: "entrance",
    label: "College entrance",
    src: "/branding/raghunathpur-college-entrance.jpg",
    alt: "The main entrance gate of Raghunathpur College, Purulia",
    position: "center 45%",
  },
] as const;

export type CampusPhoto = (typeof campusPhotos)[number];
