import { useEffect, useState } from "react";

export function useLoginMotion() {
  const [enabled, setEnabled] = useState(true);
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!preference) return;
    const update = () => setReduced(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  return {
    allowed: enabled && !reduced,
    reduced,
    toggle: () => setEnabled((value) => !value),
  };
}
