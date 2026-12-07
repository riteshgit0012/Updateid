import { ChevronDown, Search, X } from "lucide-react";

export default function BatteryComboField({
  id,
  label,
  icon: Icon,
  placeholder,
  inputMode,
  value,
  isOpen,
  loading,
  err,
  items,
  selectedId,
  emptyText,
  onFocus,
  onToggle,
  onChange,
  onClear,
  onEnter,
  onEscape,
  onSelect,
  renderPrimary,
  renderSecondary,
}) {
  return (
    <div className="eol-col">
      <label htmlFor={id} className="eol-label">
        <Icon size={17} /> {label}
      </label>

      <div className="combo">
        <div className="combo-control">
          <Search size={15} className="combo-search-icon" />
          <input
            id={id}
            className="combo-input"
            type="text"
            inputMode={inputMode}
            placeholder={placeholder}
            value={value}
            onFocus={onFocus}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onEscape();
              if (e.key === "Enter") {
                e.preventDefault();
                onEnter();
              }
            }}
            autoComplete="off"
          />
          {value && (
            <button type="button" className="icon-btn" onClick={onClear} aria-label={`Clear ${label}`}>
              <X size={15} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn combo-toggle"
            onClick={onToggle}
            aria-label={`Toggle ${label} dropdown`}
            aria-expanded={isOpen}
          >
            <ChevronDown size={17} className={isOpen ? "rotated" : ""} />
          </button>
        </div>

        {isOpen && (
          <div className="combo-menu" role="listbox" aria-label={label}>
            {loading && <div className="combo-state">Loading…</div>}
            {!loading && err && <div className="combo-state error">{err}</div>}
            {!loading && !err && items.length === 0 && <div className="combo-state">{emptyText}</div>}
            {!loading && !err && items.map((b) => (
              <button
                key={b.batteryName_id}
                type="button"
                role="option"
                aria-selected={selectedId === b.batteryName_id}
                className={"combo-item" + (selectedId === b.batteryName_id ? " selected" : "")}
                onClick={() => onSelect(b)}
              >
                <span className="combo-name">{renderPrimary(b)}</span>
                <span className="combo-meta">{renderSecondary(b)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
