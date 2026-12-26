import { useCallback, useEffect, useRef, useState } from "react";
import { BatteryCharging, Hash, Pencil, CheckCircle2 } from "lucide-react";
import { api } from "../api";
import { isJsonEqual } from "../jsonEqual.js";
import BatteryComboField from "../components/BatteryComboField.jsx";

const SCALAR_FIELDS = [
  { key: "batteryName", label: "batteryName", maxLength: 50, required: true },
  { key: "batteryType", label: "batteryType", maxLength: 20 },
  { key: "bmsParameters_id", label: "bmsParameters_id", type: "number" },
  { key: "batteryCategory", label: "batteryCategory", maxLength: 20 },
  { key: "cellTypeCode", label: "cellTypeCode", maxLength: 15 },
  { key: "bmsName", label: "bmsName", maxLength: 25 },
  { key: "dbcFileName", label: "dbcFileName", maxLength: 50 },
];

const JSON_FIELDS = [
  { key: "specialAccessJson", label: "specialAccessJson" },
  { key: "bcJson", label: "bcJson" },
  { key: "stackConditionsJson", label: "stackConditionsJson" },
  { key: "laserMarkingJson", label: "laserMarkingJson" },
  { key: "iqcJson", label: "iqcJson" },
  { key: "chargeDischargeJson", label: "chargeDischargeJson" },
  { key: "topCoverTighteningJson", label: "topCoverTighteningJson" },
  { key: "pdiJson", label: "pdiJson" },
];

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

function buildDraft(b) {
  const out = {};
  for (const f of SCALAR_FIELDS) {
    out[f.key] = b?.[f.key] !== null && b?.[f.key] !== undefined ? String(b[f.key]) : "";
  }
  for (const f of JSON_FIELDS) {
    out[f.key] = formatJsonPretty(b?.[f.key]);
  }
  return out;
}

export default function BatteryInfoPage() {
  const [nameText, setNameText] = useState("");
  const [idText, setIdText] = useState("");
  const [selected, setSelected] = useState(null);
  const [batteries, setBatteries] = useState([]);
  const [openField, setOpenField] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const [editEnabled, setEditEnabled] = useState(false);
  const [draft, setDraft] = useState(() => buildDraft(null));
  const [saving, setSaving] = useState(false);
  const [updateMsg, setUpdateMsg] = useState({ type: "", text: "" });

  const gridRef = useRef(null);

  const fetchBatteries = useCallback(async (search = "") => {
    setLoading(true);
    setErr("");
    try {
      const data = await api(`/battery-info?q=${encodeURIComponent(search)}`);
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
    setDraft(buildDraft(b));
    setUpdateMsg({ type: "", text: "" });
  }

  function clearSelection(focusField) {
    setSelected(null);
    setNameText("");
    setIdText("");
    setErr("");
    setEditEnabled(false);
    setDraft(buildDraft(null));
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
      setErr(`No battery found for ID "${target}"`);
    }
  }

  async function handleUpdate(e) {
    e.preventDefault();
    if (!selected || !editEnabled) return;

    for (const jf of JSON_FIELDS) {
      if (!isValidOptionalJson(draft[jf.key])) {
        setUpdateMsg({ type: "error", text: `${jf.label} must be valid JSON (or empty for null).` });
        return;
      }
    }

    const bmsIdParsed = draft.bmsParameters_id.trim() === "" ? null : Number(draft.bmsParameters_id);
    if (bmsIdParsed !== null && !Number.isInteger(bmsIdParsed)) {
      setUpdateMsg({ type: "error", text: "bmsParameters_id must be an integer." });
      return;
    }

    const sameScalars =
      (selected.batteryName || "").trim() === draft.batteryName.trim() &&
      ((selected.batteryType || "").trim() || "") === draft.batteryType.trim() &&
      (selected.bmsParameters_id ?? null) === bmsIdParsed &&
      ((selected.batteryCategory || "").trim() || "") === draft.batteryCategory.trim() &&
      ((selected.cellTypeCode || "").trim() || "") === draft.cellTypeCode.trim() &&
      ((selected.bmsName || "").trim() || "") === draft.bmsName.trim() &&
      ((selected.dbcFileName || "").trim() || "") === draft.dbcFileName.trim();
    const sameJson = JSON_FIELDS.every((jf) => isJsonEqual(selected[jf.key], draft[jf.key]));

    if (sameScalars && sameJson) {
      setUpdateMsg({ type: "error", text: "No changes detected. Update at least one field first." });
      return;
    }

    setSaving(true);
    setUpdateMsg({ type: "", text: "" });
    try {
      const body = {
        batteryName: draft.batteryName.trim(),
        batteryType: draft.batteryType.trim() || null,
        bmsParameters_id: bmsIdParsed,
        batteryCategory: draft.batteryCategory.trim() || null,
        cellTypeCode: draft.cellTypeCode.trim() || null,
        bmsName: draft.bmsName.trim() || null,
        dbcFileName: draft.dbcFileName.trim() || null,
      };
      for (const jf of JSON_FIELDS) {
        body[jf.key] = draft[jf.key].trim() || null;
      }

      const res = await api(`/battery-info/${selected.batteryName_id}`, {
        method: "PUT",
        body,
      });
      const updated = res.battery;
      setSelected(updated);
      setNameText(updated.batteryName);
      setBatteries((prev) =>
        prev.map((b) => (b.batteryName_id === updated.batteryName_id ? updated : b))
      );
      setDraft(buildDraft(updated));
      setEditEnabled(false);
      setUpdateMsg({ type: "ok", text: `Updated batteryName_id ${updated.batteryName_id} in master.batteryName.` });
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

  const allJsonValid = JSON_FIELDS.every((jf) => isValidOptionalJson(draft[jf.key]));

  return (
    <div className="eol-page">
      <div className="page-head">
        <h2>batteryName_info</h2>
      </div>

      <section className="panel eol-picker-panel">
        <div className="eol-picker-grid" ref={gridRef}>
          <BatteryComboField
            id="bi-battery-name-input"
            label="Battery Name"
            icon={BatteryCharging}
            placeholder="Select or search battery name…"
            value={nameText}
            isOpen={openField === "name"}
            loading={loading}
            err={err}
            items={visibleByName}
            selectedId={selected?.batteryName_id}
            emptyText="No battery found"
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
            renderSecondary={(b) => `ID: ${b.batteryName_id}${b.status ? ` · ${b.status}` : ""}`}
          />

          <BatteryComboField
            id="bi-battery-id-input"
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
            emptyText="No battery ID found"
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
            <span className="battery-chip"><strong>batteryName_id:</strong> {selected.batteryName_id}</span>
            <span className="battery-chip"><strong>batteryName:</strong> {selected.batteryName}</span>
            {selected.status && <span className={"battery-chip " + (selected.status.toLowerCase() === "ok" ? "ok" : "")}>Status: {selected.status}</span>}
          </div>
        )}
      </section>

      {selected && (
        <section className="panel eol-editor-panel">
          <div className="eol-editor-head">
            <div>
              <h3>Battery Details (ID: {selected.batteryName_id})</h3>
              <p className="muted">Read and update columns in <code>master.batteryName</code>.</p>
            </div>
            <label className={"edit-toggle" + (editEnabled ? " active" : "")}>
              <input
                type="checkbox"
                checked={editEnabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setEditEnabled(checked);
                  setUpdateMsg({ type: "", text: "" });
                  if (!checked) setDraft(buildDraft(selected));
                }}
              />
              <Pencil size={14} /> Edit
            </label>
          </div>

          <form onSubmit={handleUpdate} className="eol-editor-form">
            <div className="bms-meta-grid">
              <div className="eol-col">
                <label htmlFor="bi-id-ro" className="eol-label">batteryName_id</label>
                <input id="bi-id-ro" className="plain-input eol-input" value={selected.batteryName_id} disabled />
              </div>

              {SCALAR_FIELDS.map((f) => (
                <div className="eol-col" key={f.key}>
                  <label htmlFor={`bi-${f.key}`} className="eol-label">
                    {f.label} {f.required && <span className="req">*</span>}
                  </label>
                  <input
                    id={`bi-${f.key}`}
                    type={f.type || "text"}
                    maxLength={f.maxLength}
                    className="plain-input eol-input"
                    value={draft[f.key]}
                    disabled={!editEnabled}
                    required={!!f.required}
                    onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                  />
                </div>
              ))}
            </div>

            <div className="bi-json-grid">
              {JSON_FIELDS.map((jf) => {
                const valid = isValidOptionalJson(draft[jf.key]);
                return (
                  <div className="eol-col" key={jf.key}>
                    <label htmlFor={`bi-${jf.key}`} className="eol-label">{jf.label}</label>
                    <textarea
                      id={`bi-${jf.key}`}
                      className="plain-input lab-textarea"
                      rows={5}
                      value={draft[jf.key]}
                      disabled={!editEnabled}
                      placeholder="null"
                      onChange={(e) => setDraft({ ...draft, [jf.key]: e.target.value })}
                    />
                    {editEnabled && !valid && (
                      <span className="field-hint error">Invalid JSON in {jf.label}</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="eol-editor-actions">
              <button
                type="submit"
                className="btn-solid"
                disabled={!editEnabled || !allJsonValid || !draft.batteryName.trim() || saving}
              >
                <CheckCircle2 size={16} /> {saving ? "Updating…" : "Update"}
              </button>
              {updateMsg.text && <span className={"msg " + updateMsg.type}>{updateMsg.text}</span>}
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
