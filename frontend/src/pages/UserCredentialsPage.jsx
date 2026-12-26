import { useCallback, useEffect, useState } from "react";
import { Search, Pencil, CheckCircle2, X, Eye, EyeOff } from "lucide-react";
import { api } from "../api";
import { isJsonEqual } from "../jsonEqual.js";

function formatJsonPretty(val) {
  if (val === null || val === undefined || val === "") return "";
  try {
    const parsed = typeof val === "string" ? JSON.parse(val) : val;
    return parsed === null ? "" : JSON.stringify(parsed, null, 2);
  } catch {
    return String(val);
  }
}

function isValidOptionalJson(raw) {
  const t = (raw || "").trim();
  if (!t || t.toLowerCase() === "null") return true;
  try {
    JSON.parse(t);
    return true;
  } catch {
    return false;
  }
}

export default function UserCredentialsPage() {
  const [users, setUsers] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({
    userName: "",
    password: "",
    status: "",
    specialAccessJson: "",
  });
  const [showPw, setShowPw] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const loadUsers = useCallback(async (search = "") => {
    setLoading(true);
    setError("");
    try {
      const data = await api(`/master-users?q=${encodeURIComponent(search)}`);
      setUsers(data.users || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => loadUsers(q), 250);
    return () => clearTimeout(t);
  }, [q, loadUsers]);

  function startEdit(u) {
    setEditing(u);
    setDraft({
      userName: u.userName || "",
      password: u.password || "",
      status: u.status || "",
      specialAccessJson: formatJsonPretty(u.specialAccessJson),
    });
    setShowPw(false);
    setMsg({ type: "", text: "" });
  }

  function cancelEdit() {
    setEditing(null);
    setMsg({ type: "", text: "" });
  }

  async function handleUpdate(e) {
    e.preventDefault();
    if (!editing) return;
    if (!isValidOptionalJson(draft.specialAccessJson)) {
      setMsg({ type: "error", text: "specialAccessJson must be valid JSON (or empty for null)." });
      return;
    }

    const unchanged =
      (editing.userName || "").trim() === draft.userName.trim() &&
      (editing.password || "").trim() === draft.password.trim() &&
      (editing.status || "").trim() === draft.status.trim() &&
      isJsonEqual(editing.specialAccessJson, draft.specialAccessJson);
    if (unchanged) {
      setMsg({ type: "error", text: "No changes detected. Update at least one field first." });
      return;
    }

    setSaving(true);
    setMsg({ type: "", text: "" });
    try {
      const res = await api(`/master-users/${editing.userCredentials_id}`, {
        method: "PUT",
        body: {
          userName: draft.userName.trim(),
          password: draft.password.trim(),
          status: draft.status.trim(),
          specialAccessJson: draft.specialAccessJson.trim() || null,
        },
      });
      const updated = res.user;
      setUsers((prev) =>
        prev.map((u) => (u.userCredentials_id === updated.userCredentials_id ? updated : u))
      );
      setEditing(updated);
      setDraft({
        userName: updated.userName || "",
        password: updated.password || "",
        status: updated.status || "",
        specialAccessJson: formatJsonPretty(updated.specialAccessJson),
      });
      setMsg({ type: "ok", text: `Updated userCredentials_id ${updated.userCredentials_id}.` });
    } catch (err) {
      setMsg({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const jsonValid = isValidOptionalJson(draft.specialAccessJson);

  return (
    <div className="eol-page">
      <div className="page-head">
        <h2>User Name (userCredentials)</h2>
        <div className="tools">
          <div className="search">
            <Search size={15} />
            <input
              placeholder="Search user or ID…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search userCredentials"
            />
          </div>
        </div>
      </div>

      {error && <p className="msg error" role="alert">{error}</p>}

      {editing && (
        <section className="panel eol-editor-panel">
          <div className="eol-editor-head">
            <div>
              <h3>Edit User (ID: {editing.userCredentials_id})</h3>
              <p className="muted">Update <code>master.userCredentials</code> record.</p>
            </div>
            <button type="button" className="btn-ghost" onClick={cancelEdit}>
              <X size={15} /> Close
            </button>
          </div>

          <form onSubmit={handleUpdate} className="eol-editor-form">
            <div className="bms-meta-grid">
              <div className="eol-col">
                <label className="eol-label" htmlFor="uc-id">userCredentials_id</label>
                <input id="uc-id" className="plain-input eol-input" value={editing.userCredentials_id} disabled />
              </div>

              <div className="eol-col">
                <label className="eol-label" htmlFor="uc-name">userName <span className="req">*</span></label>
                <input
                  id="uc-name"
                  className="plain-input eol-input"
                  value={draft.userName}
                  maxLength={25}
                  onChange={(e) => setDraft({ ...draft, userName: e.target.value })}
                  required
                />
              </div>

              <div className="eol-col">
                <label className="eol-label" htmlFor="uc-pw">password <span className="req">*</span></label>
                <div className="pw-wrap">
                  <input
                    id="uc-pw"
                    type={showPw ? "text" : "password"}
                    className="plain-input eol-input"
                    value={draft.password}
                    maxLength={25}
                    onChange={(e) => setDraft({ ...draft, password: e.target.value })}
                    required
                  />
                  <button
                    type="button"
                    className="icon-btn pw-eye"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? "Hide password" : "Show password"}
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="eol-col">
                <label className="eol-label" htmlFor="uc-status">status <span className="req">*</span></label>
                <input
                  id="uc-status"
                  className="plain-input eol-input"
                  value={draft.status}
                  maxLength={45}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="eol-col">
              <label className="eol-label" htmlFor="uc-special">specialAccessJson (JSON)</label>
              <textarea
                id="uc-special"
                className="plain-input lab-textarea"
                style={{ minHeight: 100 }}
                rows={4}
                value={draft.specialAccessJson}
                placeholder='{"stations": ["dash"]} (or leave empty for null)'
                onChange={(e) => setDraft({ ...draft, specialAccessJson: e.target.value })}
              />
              {!jsonValid && <span className="field-hint error">Invalid JSON in specialAccessJson</span>}
            </div>

            <div className="eol-editor-actions">
              <button
                type="submit"
                className="btn-solid"
                disabled={saving || !jsonValid || !draft.userName.trim() || !draft.password.trim() || !draft.status.trim()}
              >
                <CheckCircle2 size={16} /> {saving ? "Updating…" : "Update"}
              </button>
              {msg.text && <span className={"msg " + msg.type}>{msg.text}</span>}
            </div>
          </form>
        </section>
      )}

      <section className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>userCredentials_id</th>
              <th>userName</th>
              <th>password</th>
              <th>status</th>
              <th>specialAccessJson</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={6} className="empty">Loading users…</td></tr>
            )}
            {!loading && users.length === 0 && (
              <tr><td colSpan={6} className="empty">No matching users found.</td></tr>
            )}
            {!loading && users.map((u) => (
              <tr key={u.userCredentials_id} className={editing?.userCredentials_id === u.userCredentials_id ? "editing" : ""}>
                <td>{u.userCredentials_id}</td>
                <td><strong>{u.userName}</strong></td>
                <td><code>{u.password}</code></td>
                <td>{u.status}</td>
                <td><pre className="json-cell">{u.specialAccessJson ?? "null"}</pre></td>
                <td className="actions">
                  <button type="button" className="icon-btn" onClick={() => startEdit(u)} aria-label={`Edit ${u.userName}`}>
                    <Pencil size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
