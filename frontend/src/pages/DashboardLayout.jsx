import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Menu, X, Home, Cpu, FlaskConical, Gauge, Link2, Users, Database, LogOut, BatteryCharging } from "lucide-react";
import { useAuth } from "../auth.jsx";
import { AvatarBadge } from "../avatars.jsx";

const MENU = [
  { to: "/dashboard", label: "Dashboard", icon: Home, end: true },
  { to: "/dashboard/eol", label: "EOL ID", icon: Cpu },
  { to: "/dashboard/lab", label: "Lab ID", icon: FlaskConical },
  { to: "/dashboard/bms", label: "BMS Parameter ID", icon: Gauge },
  { to: "/dashboard/mapping", label: "Check Mapping", icon: Link2 },
  { to: "/dashboard/users", label: "User Name", icon: Users },
  { to: "/dashboard/battery-info", label: "batteryName_info", icon: Database },
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const profileActive = pathname === "/dashboard/profile";

  // Esc key se sidebar band karein
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={"shell" + (sidebarOpen ? " sidebar-open" : "")}>
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={"sidebar" + (sidebarOpen ? " open" : "")} aria-hidden={!sidebarOpen}>
        <div className="side-head">
          <div className="side-brand"><BatteryCharging size={20} /> Vidur Portal</div>
          <button
            type="button"
            className="side-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

        <div className="side-user">
          <AvatarBadge user={user} size={38} />
          <div>
            <strong>{user.name}</strong>
            <small>@{user.username}</small>
          </div>
        </div>

        <nav>
          {MENU.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}
            >
              <Icon size={18} /> {label}
            </NavLink>
          ))}
        </nav>

        <button className="nav-item logout" onClick={() => { logout(); nav("/login"); }}>
          <LogOut size={18} /> Sign out
        </button>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="topbar-icon-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={sidebarOpen}
              title="Menu"
            >
              <Menu size={20} />
            </button>
            <Link to="/dashboard" className="topbar-home" aria-label="Dashboard home" title="Vidur Dashboard">
              <Home size={18} />
            </Link>
          </div>

          <Link
            to="/dashboard/profile"
            className={"topbar-profile" + (profileActive ? " active" : "")}
            aria-label="Open My Profile"
            title={`${user.name} — My Profile`}
          >
            <AvatarBadge user={user} size={36} />
          </Link>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
