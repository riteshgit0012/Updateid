import { Link } from "react-router-dom";
import { Cpu, FlaskConical, Gauge, Link2, ArrowRight } from "lucide-react";
import { useAuth } from "../auth.jsx";

const SECTIONS = [
  {
    to: "/dashboard/eol",
    title: "EOL ID",
    desc: "View, search, add, and update End-of-Line ID records.",
    icon: Cpu,
  },
  {
    to: "/dashboard/lab",
    title: "Lab ID",
    desc: "Manage laboratory test IDs, descriptions, and statuses.",
    icon: FlaskConical,
  },
  {
    to: "/dashboard/bms",
    title: "BMS Parameter ID",
    desc: "Track BMS parameters, values, and measurement units.",
    icon: Gauge,
  },
  {
    to: "/dashboard/mapping",
    title: "Check Mapping",
    desc: "Check mapping for Stack Serial Number, BMS Number, and Battery Barcode.",
    icon: Link2,
  },
];

export default function DashboardHome() {
  const { user } = useAuth();

  return (
    <>
      <header className="banner">
        <h2>Welcome to the Vidur Dashboard</h2>
        <p>Hello, {user.name}. Choose a module below or from the sidebar to manage records.</p>
      </header>

      <section className="dash-cards">
        {SECTIONS.map(({ to, title, desc, icon: Icon }) => (
          <Link key={to} to={to} className="dash-card">
            <div className="dash-card-icon"><Icon size={20} /></div>
            <h3>{title}</h3>
            <p>{desc}</p>
            <span className="dash-card-link">Open {title} <ArrowRight size={15} /></span>
          </Link>
        ))}
      </section>
    </>
  );
}
