import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  campusPhotos,
  collegeBranding,
  type CampusPhoto,
} from "@/lib/branding";

const highlights = [
  {
    title: "Learn",
    icon: "BookOpen",
    heading: "A little progress. Every day.",
    description:
      "Your attendance, coursework and teacher feedback, together in one place.",
    label: "ACADEMIC PROGRESS",
  },
  {
    title: "Plan",
    icon: "CalendarDays",
    heading: "Make room for what’s next.",
    description:
      "Keep up with your semester, college holidays and the dates that matter.",
    label: "YOUR COLLEGE CALENDAR",
  },
  {
    title: "Connect",
    icon: "Users",
    heading: "There’s more to college life.",
    description:
      "Discover the functions, seminars and activities that bring your campus together.",
    label: "EVENTS & CAMPUS LIFE",
  },
];

export function CampusStory({
  photo,
  onPhotoChange,
}: {
  photo: CampusPhoto;
  onPhotoChange: (photo: CampusPhoto) => void;
}) {
  const [active, setActive] = useState(0);
  const highlight = highlights[active];
  return (
    <section className="rc-campus-story" aria-labelledby="campus-heading">
      <div className="rc-campus-topline">
        <span className="rc-est">
          <span />
          Est. {collegeBranding.established}
        </span>
        <span className="rc-campus-location">
          <Icon name="MapPin" size={14} />
          {collegeBranding.location}
        </span>
      </div>
      <div className="rc-campus-copy">
        <span className="rc-overline">LEARNING. COMMUNITY. POSSIBILITY.</span>
        <h1 id="campus-heading">
          Your college.
          <br />
          <em>A little more connected.</em>
        </h1>
        <p>
          From the classroom to your next milestone. Your learning, college
          services and campus life, together in one place.
        </p>
      </div>
      <div className="rc-campus-bottom">
        <div
          className="rc-highlight-panel"
          key={active}
          id="campus-highlight"
          aria-live="polite"
          aria-atomic="true"
        >
          <span className="rc-highlight-icon" aria-hidden="true">
            <Icon name={highlight.icon} size={22} />
          </span>
          <div>
            <span className="rc-overline">{highlight.label}</span>
            <h2>{highlight.heading}</h2>
            <p>{highlight.description}</p>
          </div>
        </div>
        <div
          className="rc-highlight-options"
          role="group"
          aria-label="Explore your portal"
        >
          {highlights.map((item, index) => (
            <button
              type="button"
              key={item.title}
              aria-pressed={active === index}
              aria-controls="campus-highlight"
              onClick={() => setActive(index)}
            >
              <span className="rc-option-number">0{index + 1}</span>
              {item.title}
              <Icon name="ArrowUpRight" size={15} />
            </button>
          ))}
        </div>
      </div>
      <div
        className="rc-photo-picker"
        role="group"
        aria-label="Choose campus photograph"
      >
        <span className="rc-photo-picker-label">A glimpse of campus</span>
        <div>
          {campusPhotos.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={photo.id === item.id}
              onClick={() => onPhotoChange(item)}
            >
              <img
                src={item.src}
                alt=""
                width={48}
                height={34}
                loading="lazy"
              />
              <span>{item.label}</span>
              {photo.id === item.id && <Icon name="Check" size={14} />}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
