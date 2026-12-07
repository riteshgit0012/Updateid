import { useCallback, useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { Plus, Pencil, Trash2, Search, X, Check } from "lucide-react";
import { api } from "../api";

const SECTIONS = ["eol", "lab", "bms"];

export default function DataPage() {
  const { section } = useParams();
  if (!SECTIONS.includes(section)) return <Navigate to="/dashboard" replace />;
  return <Table key={section} section={section} />;
}

function Table({ section }) {
  const [meta, setMeta] = useState(null); // { title, fields, rows }
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // null | "new" | row id
  const [draft, setDraft] = useState({});

  const load = useCallback(async (search = "") => {
    try {
      setError("");
      setMeta(await api(`/data/${section}?q=${encodeURIComponent(search)}`));
    } catch (e) {
      setError(e.message);
    }
  }, [section]);

  useEffect(() => { load(); }, [load]);

  // search typing ke 300ms baad
  useEffect(() => {
    const t = setTimeout(() => load(q), 300);
    return () => clearTimeout(t);
  }, [q, load]);

  const startNew = () => { setDraft({}); setEditing("new"); };
  const startEdit = (row) => { setDraft(row); setEditing(row.id); };
  const cancel = () => setEditing(null);

  async function save() {
    try {
      setError("");
      if (editing === "new") await api(`/data/${section}`, { method: "POST", body: draft });
      else await api(`/data/${section}/${editing}`, { method: "PUT", body: draft });
      setEditing(null);
      load(q);
    } catch (e) {
      setError(e.message);
    }
  }

  async function remove(row) {
    if (!window.confirm("Delete this record? This can't be undone.")) return;
    try {
      await api(`/data/${section}/${row.id}`, { method: "DELETE" });
      load(q);
    } catch (e) {
      setError(e.message);
    }
  }

  if (!meta) return <p className="muted">{error || "Loading…"}</p>;

  const inputs = (
    <>
      {meta.fields.map((f) => (
        <td key={f.key}>
          <input className="cell-input" aria-label={f.label} placeholder={f.label}
            value={draft[f.key] ?? ""} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
        </td>
      ))}
      <td className="actions">
        <button className="icon-btn ok" onClick={save} aria-label="Save"><Check size={16} /></button>
        <button className="icon-btn" onClick={cancel} aria-label="Cancel"><X size={16} /></button>
      </td>
    </>
  );

  return (
    <>
      <div className="page-head">
        <h2>{meta.title}</h2>
        <div className="tools">
          <div className="search">
            <Search size={15} />
            <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          </div>
          <button className="btn-solid" onClick={startNew} disabled={editing !== null}>
            <Plus size={16} /> Add {meta.title}
          </button>
        </div>
      </div>

      {error && <p className="msg error" role="alert">{error}</p>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {meta.fields.map((f) => <th key={f.key}>{f.label}</th>)}
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {editing === "new" && <tr className="editing">{inputs}</tr>}
            {meta.rows.map((row) =>
              editing === row.id ? (
                <tr key={row.id} className="editing">{inputs}</tr>
              ) : (
                <tr key={row.id}>
                  {meta.fields.map((f) => <td key={f.key}>{row[f.key] ?? "—"}</td>)}
                  <td className="actions">
                    <button className="icon-btn" onClick={() => startEdit(row)} aria-label="Edit"><Pencil size={15} /></button>
                    <button className="icon-btn danger" onClick={() => remove(row)} aria-label="Delete"><Trash2 size={15} /></button>
                  </td>
                </tr>
              )
            )}
            {meta.rows.length === 0 && editing !== "new" && (
              <tr><td colSpan={meta.fields.length + 1} className="empty">
                No records yet. Use “Add {meta.title}” to create the first one.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
