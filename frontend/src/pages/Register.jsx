import { useState } from "react";
import { Link } from "react-router-dom";
import { BatteryCharging, User, AtSign, Mail, Lock, Eye, EyeOff, ArrowRight } from "lucide-react";
import { api } from "../api";

export default function Register() {
  const [form, setForm] = useState({ name: "", username: "", email: "", password: "" });
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      await api("/register", { method: "POST", body: form });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <main className="auth-bg">
        <div className="auth-card">
          <div className="brand-mark"><Mail size={22} /></div>
          <h1>Check your email</h1>
          <p className="muted">
            We sent a verification link to <strong>{form.email}</strong>. Open it to activate your
            account, then sign in.
          </p>
          <Link to="/login" className="btn-primary as-link">Go to sign in <ArrowRight size={16} /></Link>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-bg">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand-mark"><BatteryCharging size={22} /></div>
        <h1>Create your account</h1>
        <p className="muted">You'll verify your email before signing in.</p>

        <label htmlFor="name">Full name</label>
        <div className="field"><User size={16} />
          <input id="name" value={form.name} onChange={set("name")} required minLength={2} autoComplete="name" />
        </div>

        <label htmlFor="username">Username</label>
        <div className="field"><AtSign size={16} />
          <input id="username" value={form.username} onChange={set("username")} required
            pattern="[A-Za-z0-9_.]{3,30}" title="3-30 characters: letters, numbers, _ or ."
            autoComplete="username" />
        </div>

        <label htmlFor="email">Email</label>
        <div className="field"><Mail size={16} />
          <input id="email" type="email" value={form.email} onChange={set("email")} required autoComplete="email" />
        </div>

        <label htmlFor="password">Password</label>
        <div className="field"><Lock size={16} />
          <input id="password" type={show ? "text" : "password"} value={form.password}
            onChange={set("password")} required minLength={8} maxLength={72} autoComplete="new-password" />
          <button type="button" className="icon-btn" onClick={() => setShow(!show)}
            aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <p className="hint">At least 8 characters.</p>

        {error && <p className="msg error" role="alert">{error}</p>}

        <button className="btn-primary" disabled={busy}>
          {busy ? "Creating account…" : <>Create account <ArrowRight size={16} /></>}
        </button>

        <p className="auth-foot">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </main>
  );
}
