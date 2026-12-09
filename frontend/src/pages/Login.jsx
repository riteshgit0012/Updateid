import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BatteryCharging, User, Lock, Eye, EyeOff, ArrowRight } from "lucide-react";
import { useAuth } from "../auth.jsx";
import { api } from "../api";

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [needsVerify, setNeedsVerify] = useState(false);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(""); setInfo(""); setNeedsVerify(false); setBusy(true);
    try {
      await login(identifier, password);
      nav("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message);
      if (err.status === 403) setNeedsVerify(true);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    // Resend ke liye email chahiye; agar user ne email se login kiya hai tabhi seedha chalega
    if (!identifier.includes("@")) {
      setInfo("Enter the email you registered with in the first field, then try again.");
      return;
    }
    setError("");
    try {
      const r = await api("/resend-verification", { method: "POST", body: { email: identifier.trim() } });
      setInfo(r.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function forgot() {
    if (!identifier.trim()) {
      setError("Enter your username or email first, then click Forgot password.");
      return;
    }
    setError(""); setInfo(""); setBusy(true);
    try {
      const r = await api("/forgot-password", { method: "POST", body: { identifier: identifier.trim() } });
      setInfo(r.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-bg">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand-mark"><BatteryCharging size={22} /></div>
        <h1>Welcome back</h1>
        <p className="muted">Sign in with your username or email and password.</p>

        <label htmlFor="identifier">Username or email</label>
        <div className="field">
          <User size={16} />
          <input id="identifier" value={identifier} autoComplete="username" required autoFocus
            onChange={(e) => setIdentifier(e.target.value)} />
        </div>

        <label htmlFor="password">Password</label>
        <div className="field">
          <Lock size={16} />
          <input id="password" type={show ? "text" : "password"} value={password}
            autoComplete="current-password" required onChange={(e) => setPassword(e.target.value)} />
          <button type="button" className="icon-btn" onClick={() => setShow(!show)}
            aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        {error && <p className="msg error" role="alert">{error}</p>}
        {info && <p className="msg ok">{info}</p>}
        {needsVerify && (
          <button type="button" className="link-btn" onClick={resend}>Send the verification email again</button>
        )}

        <button className="btn-primary" disabled={busy}>
          {busy ? "Signing in…" : <>Sign in <ArrowRight size={16} /></>}
        </button>

        <button type="button" className="link-btn" onClick={forgot} disabled={busy}>
          Forgot password?
        </button>

        <p className="auth-foot">New to Vidur? <Link to="/register">Create an account</Link></p>
      </form>
    </main>
  );
}
