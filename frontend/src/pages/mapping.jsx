import { useState } from "react";
import { Search, Link2, RotateCcw } from "lucide-react";
import { api } from "../api";

const MODES = {
  stack: {
    label: "Stack Serial Number",
    placeholder: "Stack Serial Number",
    payloadKey: "stack_serial_no",
  },
  bms: {
    label: "BMS Number",
    placeholder: "BMS Number",
    payloadKey: "bms_number",
  },
  battery: {
    label: "Battery Barcode",
    placeholder: "Battery Barcode",
    payloadKey: "battery_barcode",
  },
};

export default function MappingPage() {
  const [mode, setMode] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const active = MODES[mode] || null;

  function handleModeChange(nextMode) {
    setMode(nextMode);
    setValue("");
    setError("");
    setResult(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!active) {
      setError("Please select an option from the dropdown.");
      return;
    }
    const clean = value.trim();
    if (!clean) {
      setError(`Please enter ${active.label}.`);
      setResult(null);
      return;
    }

    setBusy(true);
    setError("");
    setResult(null);
    try {
      const data = await api("/mapping/check", {
        method: "POST",
        body: {
          stack_serial_no: "",
          bms_number: "",
          battery_barcode: "",
          [active.payloadKey]: clean,
        },
      });
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function handleReset() {
    setValue("");
    setError("");
    setResult(null);
  }

  return (
    <div className="eol-page">
      <div className="page-head">
        <h2>Check Mapping</h2>
      </div>

      <section className="panel eol-picker-panel">
        <form onSubmit={handleSubmit} className="eol-editor-form">
          <div className="eol-picker-grid">
            <div className="eol-col">
              <label htmlFor="mapping-type-select" className="eol-label">Search By</label>
              <select
                id="mapping-type-select"
                className="plain-input eol-input mapping-select"
                value={mode}
                onChange={(e) => handleModeChange(e.target.value)}
              >
                <option value="">Select option…</option>
                <option value="stack">Stack Serial Number</option>
                <option value="bms">BMS Number</option>
                <option value="battery">Battery Barcode</option>
              </select>
            </div>

            {active && (
              <div className="eol-col">
                <label htmlFor="mapping-value-input" className="eol-label">{active.label}</label>
                <input
                  id="mapping-value-input"
                  className="plain-input eol-input"
                  type="text"
                  placeholder={active.placeholder}
                  value={value}
                  autoFocus
                  onChange={(e) => setValue(e.target.value)}
                />
              </div>
            )}
          </div>

          {active && (
            <div className="eol-editor-actions">
              <button type="submit" className="btn-solid" disabled={busy}>
                <Search size={16} /> {busy ? "Checking…" : "Submit"}
              </button>
              {(value || result || error) && (
                <button type="button" className="btn-ghost" onClick={handleReset} disabled={busy}>
                  <RotateCcw size={15} /> Clear
                </button>
              )}
            </div>
          )}

          {error && <p className="msg error" role="alert">{error}</p>}
        </form>
      </section>

      {result && (
        <section className="panel eol-editor-panel">
          <div className="eol-editor-head">
            <div>
              <h3>Mapping Details</h3>
              <p className="muted">
                {result.mapped
                  ? "This record is mapped to a Battery Barcode."
                  : "Record found, but not yet mapped to any Battery Barcode."}
              </p>
            </div>
            <span className={"battery-chip " + (result.mapped ? "ok" : "")}>
              <Link2 size={14} style={{ verticalAlign: "text-bottom", marginRight: 5 }} />
              {result.mapped ? "Mapped" : "Not Mapped"}
            </span>
          </div>

          <dl className="profile-grid" style={{ marginBottom: 0 }}>
            <div>
              <dt>Battery Barcode</dt>
              <dd>{result.battery_barcode?.batteryBarcode || "Not Mapped"}</dd>
            </div>
            <div>
              <dt>Battery Barcode ID</dt>
              <dd>{result.battery_barcode?.batteryBarcode_id ?? result.stack?.batteryBarcode_id ?? "—"}</dd>
            </div>
            <div>
              <dt>Current Status</dt>
              <dd>{result.battery_barcode?.currentStatus || "—"}</dd>
            </div>
            <div>
              <dt>Battery Name</dt>
              <dd>{result.battery_name?.batteryName || "—"}</dd>
            </div>
            <div>
              <dt>Battery Name ID</dt>
              <dd>{result.battery_name?.batteryName_id ?? result.battery_barcode?.batteryName_id ?? "—"}</dd>
            </div>
            <div>
              <dt>Stack Serial Number</dt>
              <dd>{result.stack?.stackSerialNo || "—"}</dd>
            </div>
            <div>
              <dt>BMS Barcode</dt>
              <dd>{result.charge_discharge?.bmsBarcode || result.bms?.bmsBarcode || "—"}</dd>
            </div>
            <div>
              <dt>Charge/Discharge Status</dt>
              <dd>{result.charge_discharge?.status || "—"}</dd>
            </div>
            <div>
              <dt>Customer Code</dt>
              <dd>{result.customer?.customerCode || "—"}</dd>
            </div>
            <div>
              <dt>TopCover - IoT Code</dt>
              <dd>{result.topcover?.iotCode || "—"}</dd>
            </div>
            <div>
              <dt>PDI - IoT Code</dt>
              <dd>{result.pdi?.iotCode || "—"}</dd>
            </div>
            <div>
              <dt>PDI - Company Code</dt>
              <dd>{result.pdi?.companyCode || "—"}</dd>
            </div>
            {result.stack?.status && (
              <div>
                <dt>Stack Status</dt>
                <dd>{result.stack.status}{result.stack.department ? ` (${result.stack.department})` : ""}</dd>
              </div>
            )}
            {result.bms?.manufactureBarcode && (
              <div>
                <dt>BMS Manufacture Barcode</dt>
                <dd>{result.bms.manufactureBarcode}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
    </div>
  );
}
