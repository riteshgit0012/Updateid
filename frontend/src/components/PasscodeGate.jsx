import { useRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { api } from "../api";

const PASSCODE_LENGTH = 4;

export default function PasscodeGate({ children }) {
  const [unlocked, setUnlocked] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shaking, setShaking] = useState(false);
  const inputRef = useRef(null);

  if (unlocked) return children;

  function triggerShake(message) {
    setError(message);
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([80, 40, 80]);
    }
  }

  async function verifyCode(code) {
    setBusy(true);
    setError("");
    try {
      await api("/master-admin/verify-passcode", {
        method: "POST",
        body: { passcode: code },
      });
      setUnlocked(true);
    } catch (err) {
      const msg =
        err?.status === 403
          ? "Invalid password"
          : err?.status === 404
          ? "Backend update not deployed yet (404). Redeploy Render server."
          : err?.message || "Server error. Please try again.";
      setPasscode("");
      triggerShake(msg);
      requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      setBusy(false);
    }
  }

  function handleChange(val) {
    if (busy) return;
    setPasscode(val);
    setError("");
    if (val.length === PASSCODE_LENGTH) {
      verifyCode(val);
    }
  }

  return (
    <div className="passcode-wrap">
      <section
        className={"panel passcode-card" + (shaking ? " shake" : "")}
        onAnimationEnd={() => setShaking(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && passcode.length > 0) verifyCode(passcode);
          }}
          className="eol-editor-form"
        >
          <div className="eol-col">
            <label htmlFor="gate-passcode" className="eol-label">Password</label>
            <div className="pw-wrap">
              <input
                ref={inputRef}
                id="gate-passcode"
                type={show ? "text" : "password"}
                inputMode="numeric"
                maxLength={PASSCODE_LENGTH}
                className={"plain-input eol-input" + (error ? " input-error" : "")}
                placeholder="Enter password"
                value={passcode}
                disabled={busy}
                autoFocus
                autoComplete="off"
                onChange={(e) => handleChange(e.target.value)}
              />
              <button
                type="button"
                className="icon-btn pw-eye"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {error && <p className="msg error" role="alert">{error}</p>}
        </form>
      </section>
    </div>
  );
}
