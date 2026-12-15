import { useCallback, useEffect, useRef, useState } from "react";
import { BatteryCharging, Hash, Pencil, CheckCircle2 } from "lucide-react";
import { api } from "../api";
import { isJsonEqual } from "../jsonEqual.js";
import BatteryComboField from "../components/BatteryComboField.jsx";

function formatJsonPretty(val) {
  if (val === null || val === undefined || val === "") return "";
  try {
    const parsed = typeof val === "string" ? JSON.parse(val) : val;
    return JSON.stringify(parsed, null, 2);
  } catch {
    return String(val);
  }
}

function tryParseJson(raw) {
  try {
    return { ok: true, value: JSON.parse(raw.trim()) };
  } catch {
    return { ok: false, value: null };
  }
}

export default function BmsParameterPage() {
  const [nameText, setNameText] = useState("");
  const [idText, setIdText] = useState("");
  const [selected, setSelected] = useState(null);
  const [batteries, setBatteries] = useState([]);
  const [openField, setOpenField] = useState(null); // null | "name" | "id"
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  // master.bmsParameters loaded row + edit draft
  const [bmsParam, setBmsParam] = useState(null);
  const [paramLoading, setParamLoading] = useState(false);
  const [paramErr, setParamErr] = useState("");
  const [editEnabled, setEditEnabled] = useState(false);
  const [draft, setDraft] = useState({
    bmsName: "",
    bmsSpecification: "",
    status: "OK",
    remarks: "",
    bmsSignalCount: 0,
    bmsSignalsJson: "{}",
    canIdJson: "",
  });
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [updateMsg, setUpdateMsg] = useState({ type: "", text: "" });
  const [history, setHistory] = useState([]);

  const gridRef = useRef(null);

  const loadDraftFromParam = useCallback((param, battery) => {
    setDraft({
      bmsName: param?.bmsName ?? battery?.bmsName ?? "",
      bmsSpecification: param?.bmsSpecification ?? "",
      status: param?.status ?? "OK",
      remarks: param?.remarks ?? "",
      bmsSignalCount: param?.bmsSignalCount ?? 0,
      bmsSignalsJson: param?.bmsSignalsJson !== undefined ? formatJsonPretty(param.bmsSignalsJson) : "{}",
      canIdJson: param?.canIdJson ? formatJsonPretty(param.canIdJson) : "",
    });
  }, []);

  const fetchBatteries = useCallback(async (search = "") => {
    setLoading(true);
    setErr("");
    try {
      const data = await api(`/bms/batteries?q=${encodeURIComponent(search)}`);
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

  const fetchBmsParam = useCallback(
    async (battery) => {
      setBmsParam(null);
      setParamErr("");
      if (battery?.bmsParameters_id === null || battery?.bmsParameters_id === undefined) {
        loadDraftFromParam(null, battery);
        return;
      }
      setParamLoading(true);
      try {
        const data = await api(`/bms/parameters/${battery.bmsParameters_id}`);
        setBmsParam(data.parameter);
        loadDraftFromParam(data.parameter, battery);
      } catch (e) {
        setParamErr(e.message);
        loadDraftFromParam(null, battery);
      } finally {
        setParamLoading(false);
      }
    },
    [loadDraftFromParam]
  );

  const fetchHistory = useCallback(async () => {
    try {
      const data = await api("/bms/history");
      setHistory(data.history || []);
    } catch {
      // ignore initial history load failures
    }
  }, []);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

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
    setComment("");
    setUpdateMsg({ type: "", text: "" });
    fetchBmsParam(b);
  }

  function clearSelection(focusField) {
    setSelected(null);
    setNameText("");
    setIdText("");
    setErr("");
    setBmsParam(null);
    setParamErr("");
    setEditEnabled(false);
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

  function handleSignalsChange(val) {
    const parsed = tryParseJson(val);
    let nextCount = draft.bmsSignalCount;
    if (parsed.ok) {
      if (Array.isArray(parsed.value) || (parsed.value && typeof parsed.value === "object")) {
        nextCount = Array.isArray(parsed.value)
          ? parsed.value.length
          : Object.keys(parsed.value).length;
      } else if (parsed.value === null) {
        nextCount = 0;
      }
    }
    setDraft((prev) => ({ ...prev, bmsSignalsJson: val, bmsSignalCount: nextCount }));
  }

  async function handleUpdate(e) {
    e.preventDefault();
    if (!selected || !editEnabled) return;
    const sigCheck = tryParseJson(draft.bmsSignalsJson);
    if (!sigCheck.ok) {
      setUpdateMsg({ type: "error", text: "bmsSignalsJson must be valid JSON." });
      return;
    }
    if (draft.canIdJson.trim() && !tryParseJson(draft.canIdJson).ok) {
      setUpdateMsg({ type: "error", text: "canIdJson must be valid JSON (or leave empty)." });
      return;
    }
    if (bmsParam && isJsonEqual(draft.bmsSignalsJson, bmsParam.bmsSignalsJson)) {
      setUpdateMsg({
        type: "error",
        text: "Please update bmsSignalsJson first before submitting — JSON change is required.",
      });
      return;
    }
    if (!comment.trim()) {
      setUpdateMsg({ type: "error", text: "Please enter a comment before updating." });
      return;
    }

    setSaving(true);
    setUpdateMsg({ type: "", text: "" });
    try {
      const res = await api(`/bms/batteries/${selected.batteryName_id}/bms-parameter`, {
        method: "PUT",
        body: {
          bmsName: draft.bmsName.trim(),
          bmsSpecification: draft.bmsSpecification.trim(),
          status: draft.status.trim() || null,
          remarks: draft.remarks.trim() || null,
          bmsSignalCount: Number(draft.bmsSignalCount) || 0,
          bmsSignalsJson: draft.bmsSignalsJson.trim(),
          canIdJson: draft.canIdJson.trim() || null,
          comment: comment.trim(),
        },
      });
      const updatedBattery = {
        ...selected,
        bmsParameters_id: res.battery.bmsParameters_id,
      };
      setSelected(updatedBattery);
      setBatteries((prev) =>
        prev.map((b) => (b.batteryName_id === updatedBattery.batteryName_id ? updatedBattery : b))
      );
      setBmsParam(res.parameter);
      loadDraftFromParam(res.parameter, updatedBattery);
      setEditEnabled(false);
      setComment("");
      setUpdateMsg({
        type: "ok",
        text: `Created new BMS Parameter ID ${res.parameter.bmsParameters_id}, updated batteryName, and logged to vidurLogs.`,
      });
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

  const signalsValid = tryParseJson(draft.bmsSignalsJson).ok;
  const canValid = !draft.canIdJson.trim() || tryParseJson(draft.canIdJson).ok;
  const canSubmit =
    editEnabled &&
    draft.bmsName.trim().length > 0 &&
    draft.bmsSpecification.trim().length > 0 &&
    signalsValid &&
    canValid &&
    comment.trim().length > 0 &&
    !saving;

  return (
    <div className="eol-page">
      <div className="page-head">
        <h2>BMS Parameter ID</h2>
      </div>

      <section className="panel eol-picker-panel">
        <div className="eol-picker-grid" ref={gridRef}>
          <BatteryComboField
            id="bms-battery-name-input"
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
                setBmsParam(null);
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
            id="bms-battery-id-input"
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
                setBmsParam(null);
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
            <span className="battery-chip"><strong>bmsParameters_id:</strong> {selected.bmsParameters_id ?? "null"}</span>
            <span className="battery-chip"><strong>bmsName:</strong> {selected.bmsName || "—"}</span>
            <span className="battery-chip"><strong>dbcFileName:</strong> {selected.dbcFileName || "—"}</span>
            <span className="battery-chip ok">Status: {selected.status}</span>
          </div>
        )}
      </section>

      {selected && (
        <section className="panel eol-editor-panel">
          <div className="eol-editor-head">
            <div>
              <h3>bmsParameters (ID: {selected.bmsParameters_id ?? "None"})</h3>
              <p className="muted">
                {paramLoading
                  ? "Fetching BMS parameter details…"
                  : paramErr
                  ? paramErr
                  : "Updating creates a new bmsParameters_id (old record stays unchanged) and links it to batteryName."}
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
                    loadDraftFromParam(bmsParam, selected);
                    setComment("");
                  }
                }}
              />
              <Pencil size={14} /> Edit
            </label>
          </div>

          <form onSubmit={handleUpdate} className="eol-editor-form">
            <div className="bms-meta-grid">
              <div className="eol-col">
                <label htmlFor="bms-name-input" className="eol-label">bmsName <span className="req">*</span></label>
                <input
                  id="bms-name-input"
                  className="plain-input eol-input"
                  value={draft.bmsName}
                  maxLength={30}
                  disabled={!editEnabled}
                  onChange={(e) => setDraft({ ...draft, bmsName: e.target.value })}
                  required
                />
              </div>

              <div className="eol-col">
                <label htmlFor="bms-spec-input" className="eol-label">bmsSpecification <span className="req">*</span></label>
                <input
                  id="bms-spec-input"
                  className="plain-input eol-input"
                  value={draft.bmsSpecification}
                  maxLength={20}
                  disabled={!editEnabled}
                  onChange={(e) => setDraft({ ...draft, bmsSpecification: e.target.value })}
                  required
                />
              </div>

              <div className="eol-col">
                <label htmlFor="bms-status-input" className="eol-label">status</label>
                <input
                  id="bms-status-input"
                  className="plain-input eol-input"
                  value={draft.status}
                  maxLength={45}
                  disabled={!editEnabled}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                />
              </div>

              <div className="eol-col">
                <label htmlFor="bms-remarks-input" className="eol-label">remarks</label>
                <input
                  id="bms-remarks-input"
                  className="plain-input eol-input"
                  value={draft.remarks}
                  maxLength={45}
                  disabled={!editEnabled}
                  onChange={(e) => setDraft({ ...draft, remarks: e.target.value })}
                />
              </div>

              <div className="eol-col">
                <label htmlFor="bms-count-input" className="eol-label">bmsSignalCount</label>
                <input
                  id="bms-count-input"
                  type="number"
                  min={0}
                  className="plain-input eol-input"
                  value={draft.bmsSignalCount}
                  disabled={!editEnabled}
                  onChange={(e) => setDraft({ ...draft, bmsSignalCount: e.target.value })}
                />
              </div>

              <div className="eol-col">
                <label htmlFor="bms-dbc-input" className="eol-label">dbcFileName (batteryName)</label>
                <input
                  id="bms-dbc-input"
                  className="plain-input eol-input"
                  value={selected.dbcFileName || ""}
                  disabled
                />
              </div>
            </div>

            <div className="eol-col">
              <label htmlFor="bms-signals-input" className="eol-label">bmsSignalsJson (JSON) <span className="req">*</span></label>
              <textarea
                id="bms-signals-input"
                className="plain-input lab-textarea"
                rows={8}
                value={draft.bmsSignalsJson}
                disabled={!editEnabled}
                onChange={(e) => handleSignalsChange(e.target.value)}
              />
              <span className={"field-hint" + (editEnabled && !signalsValid ? " error" : "")}>
                {editEnabled && !signalsValid ? "Invalid JSON format in bmsSignalsJson" : "Valid JSON required"}
              </span>
            </div>

            <div className="eol-col">
              <label htmlFor="bms-can-input" className="eol-label">canIdJson (optional JSON)</label>
              <textarea
                id="bms-can-input"
                className="plain-input lab-textarea"
                style={{ minHeight: 80 }}
                rows={3}
                value={draft.canIdJson}
                disabled={!editEnabled}
                placeholder="Optional JSON (leave empty for null)"
                onChange={(e) => setDraft({ ...draft, canIdJson: e.target.value })}
              />
              {editEnabled && !canValid && <span className="field-hint error">Invalid JSON in canIdJson</span>}
            </div>

            <div className="eol-col">
              <label htmlFor="bms-comment-input" className="eol-label">
                Comment <span className="req">*</span>
              </label>
              <input
                id="bms-comment-input"
                className="plain-input eol-input"
                value={comment}
                disabled={!editEnabled}
                maxLength={70}
                placeholder="Why are you creating a new BMS parameter version?"
                onChange={(e) => setComment(e.target.value)}
                required
              />
              <span className="field-hint">Required (max 70 chars) — {comment.length}/70</span>
            </div>

            <div className="eol-editor-actions">
              <button type="submit" className="btn-solid" disabled={!canSubmit}>
                <CheckCircle2 size={16} /> {saving ? "Creating new version…" : "Update"}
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
