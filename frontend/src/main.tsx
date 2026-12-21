import { createRoot } from "react-dom/client";
import { SchoolApp } from "@/components/dashboard/SchoolApp";
import "./styles.css";
import "@/components/ui/branding.css";
import "@/components/dashboard/dashboard.css";
import "@/features/auth/login.css";
import "@/features/attendance/staff-attendance.css";
createRoot(document.getElementById("root")!).render(<SchoolApp />);

import "@/features/work/work.css";
if ((import.meta as any).env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
