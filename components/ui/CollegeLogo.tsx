import { collegeBranding } from "@/lib/branding";

export function CollegeLogo({
  size = 48,
  className = "",
  decorative = false,
}: {
  size?: number;
  className?: string;
  decorative?: boolean;
}) {
  return (
    <img
      src={collegeBranding.logo}
      alt={decorative ? "" : "Raghunathpur College emblem"}
      width={size}
      height={size}
      className={"college-logo " + className}
      draggable={false}
    />
  );
}
