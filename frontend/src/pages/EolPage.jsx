import { useCallback, useEffect, useRef, useState } from "react";
import { BatteryCharging, Hash, Pencil, CheckCircle2 } from "lucide-react";
import { api } from "../api";
import { isJsonEqual } from "../jsonEqual.js";
import BatteryComboField from "../components/BatteryComboField.jsx";

function isValidSingleIdJson(raw) {
  try {
    const parsed = JSON.parse(raw.trim());
    return (
      Array.isArray(parsed) &&
      parsed.length === 1 &&
      typeof parsed[0] === "number" &&
      Number.isInteger(parsed[0])
    );
  } catch {
    return false;
  }
}

function formatEolDisplay(val) {
  if (val === null || val === undefined || val === "") return "";
  return typeof val === "string" ? val : JSON.stringify(val);
}

export default function EolPage() {
  const [nameText, setNameText] = useState("");
  const [idText, setIdText] = useState("");
  const [selected, setSelected] = useState(null);
  const [batteries, setBatteries] = useState([]);
  const [openField, setOpenField] = useState(null); // null | "name" | "id"
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  // eolProgram_id edit state
  const [editEnabled, setEditEnabled] = useState(false);
  const [eolDraft, setEolDraft] = useState("");
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [updateMsg, setUpdateMsg] = useState({ type: "", text: "" });
  const [history, setHistory] = useState([]);

  const gridRef = useRef(null);

  const fetchBatteries = useCallback(async (search = "") => {
    setLoading(true);
    setErr("");
    try {
      const data = await api(`/eol/batteries?q=${encodeURIComponent(search)}`);
      const rows = data.batteries || [];
      setBatteries(rows);
      return rows;
    } catch (e) {
      setErr(e.message);
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchHistory = useCallback(async (batteryId = null) => {
    try {
      const qs = batteryId !== null ? `?battery_id=${batteryId}` : "";
      const data = await api(`/eol/history${qs}`);
      setHistory(data.history || []);
    } catch {
      // ignore initial history load failures
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  // Click outside par dropdown band karein
  useEffect(() => {
    const onDown = (e) => {
      if (gridRef.current && !gridRef.current.contains(e.target)) setOpenField(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const currentQuery = useCallback(
    (field) => {
      const raw = field === "name" ? nameText : idText;
      const matchesSelected =
        selected &&
        ((field === "name" && raw === selected.batteryName) ||
          (field === "id" && raw === String(selected.batteryName_id)));
      return matchesSelected ? "" : raw;
    },
    [nameText, idText, selected]
  );

  // Typing ke 250ms baad dynamic DB search
  useEffect(() => {
    if (!openField) return;
    const t = setTimeout(() => fetchBatteries(currentQuery(openField)), 250);
    return () => clearTimeout(t);
  }, [openField, currentQuery, fetchBatteries]);

  function openDropdown(field) {
    setOpenField(field);
    fetchBatteries(currentQuery(field));
  }

  function pickBattery(b) {
    setSelected(b);
    setNameText(b.batteryName);
    setIdText(String(b.batteryName_id));
    setOpenField(null);
    setErr("");
    setEditEnabled(false);
    setEolDraft(formatEolDisplay(b.eolProgram_id));
    setComment("");
    setUpdateMsg({ type: "", text: "" });
  }

  function clearSelection(focusField) {
    setSelected(null);
    setNameText("");
    setIdText("");
    setErr("");
    setEditEnabled(false);
    setEolDraft("");
    setComment("");
    setUpdateMsg({ type: "", text: "" });
    setOpenField(focusField);
    fetchBatteries("");
  }

  async function submitIdEnter() {
    const target = idText.trim();
    if (!target) return;
    const exactLocal = batteries.find((b) => String(b.batteryName_id) === target);
    if (exactLocal) return pickBattery(exactLocal);

    const rows = await fetchBatteries(target);
    const exactRemote = rows.find((b) => String(b.batteryName_id) === target);
    if (exactRemote) pickBattery(exactRemote);
    else if (rows.length === 1) pickBattery(rows[0]);
    else {
      setOpenField("id");
      setErr(`No OK-status battery found for ID "${target}"`);
    }
  }

  async function handleUpdate(e) {
    e.preventDefault();
    if (!selected || !editEnabled) return;
    if (!isValidSingleIdJson(eolDraft)) {
      setUpdateMsg({ type: "error", text: "EOL ID must be JSON format with a single integer, e.g. [123]" });
      return;
    }
    if (isJsonEqual(eolDraft, selected.eolProgram_id)) {
      setUpdateMsg({ type: "error", text: "Please update EOL ID first before submitting — no changes detected." });
      return;
    }
    if (!comment.trim()) {
      setUpdateMsg({ type: "error", text: "Please enter a comment before updating." });
      return;
    }

    setSaving(true);
    setUpdateMsg({ type: "", text: "" });
    try {
      const res = await api(`/eol/batteries/${selected.batteryName_id}/eol-program`, {
        method: "PUT",
        body: { eol_program_id: eolDraft.trim(), comment: comment.trim() },
      });
      const updatedEol = res.battery.eolProgram_id;
      const updatedBattery = { ...selected, eolProgram_id: updatedEol };
      setSelected(updatedBattery);
      setBatteries((prev) =>
        prev.map((b) => (b.batteryName_id === updatedBattery.batteryName_id ? updatedBattery : b))
      );
      setEolDraft(updatedEol);
      setEditEnabled(false);
      setComment("");
      setUpdateMsg({ type: "ok", text: "eolProgram_id updated and logged to vidurLogs." });
      if (res.log) {
        setHistory((prev) => [res.log, ...prev]);
      }
    } catch (errRes) {
      setUpdateMsg({ type: "error", text: errRes.message });
    } finally {
      setSaving(false);
    }
  }

  const nameFilter = selected && nameText === selected.batteryName ? "" : nameText.trim().toLowerCase();
  const visibleByName = batteries.filter((b) => !nameFilter || b.batteryName.toLowerCase().includes(nameFilter));

  const idFilter = selected && idText === String(selected.batteryName_id) ? "" : idText.trim();
  const visibleById = batteries.filter((b) => !idFilter || String(b.batteryName_id).includes(idFilter));

  const validJson = isValidSingleIdJson(eolDraft);
  const canSubmit = editEnabled && validJson && comment.trim().length > 0 && !saving;

  return (
    <div className="eol-page">
      <div className="page-head">
        <h2>EOL ID</h2>
      </div>

      <section className="panel eol-picker-panel">
        <div className="eol-picker-grid" ref={gridRef}>
          <BatteryComboField
            id="battery-name-input"
            label="Battery Name"
            icon={BatteryCharging}
            placeholder="Select or search battery name…"
            value={nameText}
            isOpen={openField === "name"}
            loading={loading}
            err={err}
            items={visibleByName}
            selectedId={selected?.batteryName_id}
            emptyText="No OK-status battery found"
            onFocus={() => openDropdown("name")}
            onToggle={() => (openField === "name" ? setOpenField(null) : openDropdown("name"))}
            onChange={(val) => {
              setNameText(val);
              setErr("");
              if (selected && val !== selected.batteryName) {
                setSelected(null);
                setIdText("");
                setEditEnabled(false);
              }
              if (openField !== "name") setOpenField("name");
            }}
            onClear={() => clearSelection("name")}
            onEscape={() => setOpenField(null)}
            onEnter={() => visibleByName.length > 0 && pickBattery(visibleByName[0])}
            onSelect={pickBattery}
            renderPrimary={(b) => b.batteryName}
            renderSecondary={(b) => `ID: ${b.batteryName_id}`}
          />

          <BatteryComboField
            id="battery-id-input"
            label="Battery ID"
            icon={Hash}
            inputMode="numeric"
            placeholder="Enter or select battery ID…"
            value={idText}
            isOpen={openField === "id"}
            loading={loading}
            err={err}
            items={visibleById}
            selectedId={selected?.batteryName_id}
            emptyText="No OK-status battery ID found"
            onFocus={() => openDropdown("id")}
            onToggle={() => (openField === "id" ? setOpenField(null) : openDropdown("id"))}
            onChange={(val) => {
              setIdText(val);
              setErr("");
              if (selected && val !== String(selected.batteryName_id)) {
                setSelected(null);
                setNameText("");
                setEditEnabled(false);
              }
              if (openField !== "id") setOpenField("id");
            }}
            onClear={() => clearSelection("id")}
            onEscape={() => setOpenField(null)}
            onEnter={submitIdEnter}
            onSelect={pickBattery}
            renderPrimary={(b) => `ID: ${b.batteryName_id}`}
            renderSecondary={(b) => b.batteryName}
          />
        </div>

        {selected && (
          <div className="battery-chip-row">
            <span className="battery-chip"><strong>Battery ID:</strong> {selected.batteryName_id}</span>
            <span className="battery-chip"><strong>Battery Name:</strong> {selected.batteryName}</span>
            {selected.batteryCategory && <span className="battery-chip">{selected.batteryCategory}</span>}
            {selected.batteryType && <span className="battery-chip">{selected.batteryType}</span>}
            <span className="battery-chip ok">Status: {selected.status}</span>
          </div>
        )}
      </section>

      {selected && (
        <section className="panel eol-editor-panel">
          <div className="eol-editor-head">
            <div>
              <h3>eolProgram_id</h3>
              <p className="muted">
                Present value in <code>batteryName</code>:{" "}
                <strong>{formatEolDisplay(selected.eolProgram_id) || "null"}</strong>
              </p>
            </div>
            <label className={"edit-toggle" + (editEnabled ? " active" : "")}>
              <input
                type="checkbox"
                checked={editEnabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setEditEnabled(checked);
                  setUpdateMsg({ type: "", text: "" });
                  if (!checked) {
                    setEolDraft(formatEolDisplay(selected.eolProgram_id));
                    setComment("");
                  }
                }}
              />
              <Pencil size={14} /> Edit
            </label>
          </div>

          <form onSubmit={handleUpdate} className="eol-editor-form">
            <div className="eol-editor-fields">
              <div className="eol-col">
                <label htmlFor="eol-program-input" className="eol-label">eolProgram_id (JSON)</label>
                <input
                  id="eol-program-input"
                  className="plain-input eol-input"
                  value={eolDraft}
                  disabled={!editEnabled}
                  placeholder="[123]"
                  onChange={(e) => setEolDraft(e.target.value)}
                />
                <span className={"field-hint" + (editEnabled && eolDraft && !validJson ? " error" : "")}>
                  {editEnabled && eolDraft && !validJson
                    ? "Invalid format — use single integer JSON array like [123]"
                    : "JSON array with single integer only, e.g. [123]"}
                </span>
              </div>

              <div className="eol-col">
                <label htmlFor="eol-comment-input" className="eol-label">
                  Comment <span className="req">*</span>
                </label>
                <input
                  id="eol-comment-input"
                  className="plain-input eol-input"
                  value={comment}
                  disabled={!editEnabled}
                  maxLength={70}
                  placeholder="Why are you changing this EOL ID?"
                  onChange={(e) => setComment(e.target.value)}
                  required
                />
                <span className="field-hint">
                  Required (max 70 chars) — {comment.length}/70
                </span>
              </div>
            </div>

            <div className="eol-editor-actions">
              <button type="submit" className="btn-solid" disabled={!canSubmit}>
                <CheckCircle2 size={16} /> {saving ? "Updating…" : "Update"}
              </button>
              {updateMsg.text && <span className={"msg " + updateMsg.type}>{updateMsg.text}</span>}
            </div>
          </form>
        </section>
      )}

      {history.length > 0 && (
        <section className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Battery ID</th>
                <th>Battery Name</th>
                <th>Update Type</th>
                <th>Previous Value</th>
                <th>Updated Value</th>
                <th>Comment</th>
                <th>Username</th>
              </tr>
            </thead>
            <tbody>
              {history.map((row) => (
                <tr key={row.id}>
                  <td>{row.battery_id}</td>
                  <td>{row.battery_name}</td>
                  <td>{row.update_type}</td>
                  <td><code>{row.previous_value ?? "null"}</code></td>
                  <td><code>{row.updated_value}</code></td>
                  <td>{row.comment}</td>
                  <td>{row.username}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
