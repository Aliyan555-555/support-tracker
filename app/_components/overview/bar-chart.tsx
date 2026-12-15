"use client";

/** Single-series horizontal bars. Every value is printed, so the list is also its own table view. */
export function BarChart({ caption, unit, data, onSelect, canSelect }: {
  caption: string; unit: string; data: { key: string; label: string; value: number }[];
  onSelect?: (key: string) => void; canSelect?: (key: string) => boolean;
}) {
  const max = Math.max(1, ...data.map((item) => item.value));
  return (
    <ul className="bars" aria-label={caption}>
      {data.map((item) => {
        const text = `${item.label}: ${item.value} ${unit}${item.value === 1 ? "" : "s"}`;
        const body = (
          <>
            <span className="bar-label">{item.label}</span>
            <span className="bar-track" aria-hidden="true">{item.value > 0 && <span className="bar-fill" style={{ width: `${(item.value / max) * 100}%` }} />}</span>
            <span className="bar-value">{item.value}</span>
          </>
        );
        return (
          <li key={item.label}>
            {onSelect && item.key && (canSelect?.(item.key) ?? true)
              ? <button type="button" className="bar-row bar-button" title={text} aria-label={`${text}. Show tickets`} onClick={() => onSelect(item.key)}>{body}</button>
              : <div className="bar-row" title={text}>{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}
