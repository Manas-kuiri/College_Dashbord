import type { CampusPhoto } from "@/lib/branding";

export function CampusBackdrop({
  photo,
  className = "",
}: {
  photo: CampusPhoto;
  className?: string;
}) {
  return (
    <div className={`campus-backdrop ${className}`} aria-hidden="true">
      <img
        key={photo.id}
        src={photo.src}
        alt=""
        className="campus-backdrop-image"
        style={{ objectPosition: photo.position }}
        fetchPriority="high"
        decoding="async"
        draggable={false}
      />
      <div className="campus-backdrop-shade" />
    </div>
  );
}
