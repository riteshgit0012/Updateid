import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Lock, Eye, EyeOff, ArrowRight, KeyRound } from "lucide-react";
import { api } from "../api";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!token) {
      setError("This reset link is missing its token.");
      return;
    }
    setError(""); setBusy(true);
    try {
      await api("/reset-password", { method: "POST", body: { token, password } });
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
          <div className="brand-mark"><KeyRound size={22} /></div>
          <h1>Password updated</h1>
          <p className="muted">Your password has been reset. You can sign in now.</p>
          <Link to="/login" className="btn-primary as-link">Go to sign in <ArrowRight size={16} /></Link>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-bg">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand-mark"><KeyRound size={22} /></div>
        <h1>Reset password</h1>
        <p className="muted">Choose a new password for your account.</p>

        <label htmlFor="new-password">New password</label>
        <div className="field">
          <Lock size={16} />
          <input id="new-password" type={show ? "text" : "password"} value={password}
            onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={72}
            autoComplete="new-password" autoFocus />
          <button type="button" className="icon-btn" onClick={() => setShow(!show)}
            aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <p className="hint">At least 8 characters.</p>

        {error && <p className="msg error" role="alert">{error}</p>}

        <button className="btn-primary" disabled={busy}>
          {busy ? "Updating…" : <>Update password <ArrowRight size={16} /></>}
        </button>

        <p className="auth-foot"><Link to="/login">Back to sign in</Link></p>
      </form>
    </main>
  );
}
