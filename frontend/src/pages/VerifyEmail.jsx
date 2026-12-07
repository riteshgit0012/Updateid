import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MailCheck, MailX, ArrowRight } from "lucide-react";
import { api } from "../api";

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const [state, setState] = useState({ status: "loading", message: "" });
  const ran = useRef(false); // StrictMode me double call se bachne ke liye

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const token = params.get("token");
    if (!token) return setState({ status: "error", message: "This link is missing its token." });
    api(`/verify-email?token=${encodeURIComponent(token)}`)
      .then((r) => setState({ status: "ok", message: r.message }))
      .catch((e) => setState({ status: "error", message: e.message }));
  }, [params]);

  return (
    <main className="auth-bg">
      <div className="auth-card">
        <div className="brand-mark">
          {state.status === "error" ? <MailX size={22} /> : <MailCheck size={22} />}
        </div>
        <h1>
          {state.status === "loading" && "Verifying your email…"}
          {state.status === "ok" && "Email verified"}
          {state.status === "error" && "Couldn't verify"}
        </h1>
        <p className="muted">{state.message}</p>
        {state.status !== "loading" && (
          <Link to="/login" className="btn-primary as-link">Go to sign in <ArrowRight size={16} /></Link>
        )}
      </div>
    </main>
  );
}
