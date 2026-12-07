import { Cpu, ShieldCheck, Sparkles, Zap } from "lucide-react";

function PersonSvg({ hair, skin, shirt, beard = false, glasses = false }) {
  return (
    <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#e8eefc" />
      <path d="M12 60c2-12 10-18 20-18s18 6 20 18" fill={shirt} />
      <rect x="27" y="36" width="10" height="9" rx="4" fill={skin} />
      <circle cx="32" cy="27" r="12" fill={skin} />
      <path d="M20 25c0-8 5-13 12-13s12 5 12 13c-2-4-6-6-12-6s-10 2-12 6z" fill={hair} />
      {beard && (
        <path d="M21 29c0 7 5 12 11 12s11-5 11-12c-2 3-6 5-11 5s-9-2-11-5z" fill={hair} />
      )}
      <circle cx="27.5" cy="26.5" r="1.4" fill="#1e2438" />
      <circle cx="36.5" cy="26.5" r="1.4" fill="#1e2438" />
      {glasses && (
        <g stroke="#1e2438" strokeWidth="1.6" fill="none">
          <rect x="23" y="23.5" width="7.5" height="5.5" rx="1.8" />
          <rect x="33.5" y="23.5" width="7.5" height="5.5" rx="1.8" />
          <line x1="30.5" y1="26" x2="33.5" y2="26" />
        </g>
      )}
      <path d="M28.5 32.5c2 1.8 5 1.8 7 0" stroke="#7c3f2c" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export const PRESET_AVATARS = [
  {
    id: "preset:avatar-1",
    label: "Classic",
    render: () => <PersonSvg hair="#3b2820" skin="#f1c29b" shirt="#3b66c4" beard />,
  },
  {
    id: "preset:avatar-2",
    label: "Engineer",
    render: () => <PersonSvg hair="#1f2937" skin="#eab892" shirt="#4f46e5" glasses />,
  },
  {
    id: "preset:avatar-3",
    label: "Analyst",
    render: () => <PersonSvg hair="#5c3317" skin="#f4ccb0" shirt="#0d9488" />,
  },
  {
    id: "preset:avatar-4",
    label: "Lead",
    render: () => <PersonSvg hair="#2b1d16" skin="#d89b72" shirt="#7c3aed" beard glasses />,
  },
  {
    id: "preset:icon-zap",
    label: "Energy",
    bg: "linear-gradient(135deg, #2563eb, #06b6d4)",
    icon: Zap,
  },
  {
    id: "preset:icon-cpu",
    label: "Hardware",
    bg: "linear-gradient(135deg, #4f46e5, #7c3aed)",
    icon: Cpu,
  },
  {
    id: "preset:icon-shield",
    label: "Admin",
    bg: "linear-gradient(135deg, #059669, #10b981)",
    icon: ShieldCheck,
  },
  {
    id: "preset:icon-sparkles",
    label: "Smart",
    bg: "linear-gradient(135deg, #db2777, #f97316)",
    icon: Sparkles,
  },
];

export function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "U";
}

export function AvatarBadge({ user, avatarOverride, size = 38 }) {
  const val = avatarOverride !== undefined ? avatarOverride : (user?.avatar || "");
  const style = { width: size, height: size, fontSize: Math.round(size * 0.34) };

  if (val.startsWith("data:image/")) {
    return (
      <span className="avatar avatar-media" style={style}>
        <img src={val} alt={user?.name || "Profile"} />
      </span>
    );
  }

  const preset = PRESET_AVATARS.find((p) => p.id === val);
  if (preset) {
    if (preset.render) {
      return (
        <span className="avatar avatar-media" style={style}>
          {preset.render()}
        </span>
      );
    }
    const Icon = preset.icon;
    return (
      <span className="avatar" style={{ ...style, background: preset.bg }}>
        <Icon size={Math.round(size * 0.5)} />
      </span>
    );
  }

  return (
    <span className="avatar" style={style}>
      {getInitials(user?.name)}
    </span>
  );
}
