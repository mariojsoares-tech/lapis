// Phone-width switcher for the multi-pane pages (opportunity, meetings).
// On a wide window all panes sit side by side and this is hidden by CSS; on a
// narrow one only the pane named by the parent's `data-mobile-pane` shows.

export function MobilePaneTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="mobile-pane-tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === value}
          className={`mobile-pane-tab${t.id === value ? " active" : ""}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
