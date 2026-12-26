import React from "react";

interface BarItem {
  label: string;
  value: number;
  displayValue: string;
  color?: string;
}

export function BarChart({ items, emptyText = "No data in selected period." }: { items: BarItem[]; emptyText?: string }) {
  if (!items.length) {
    return <div className="fg-empty">{emptyText}</div>;
  }
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {items.map((item) => {
        const pct = Math.max(2, Math.round((item.value / max) * 100));
        return (
          <div key={item.label}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 4 }}>
              <span style={{ fontWeight: 600 }}>{item.label}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", color: "#475569" }}>{item.displayValue}</span>
            </div>
            <div style={{ height: 10, background: "#f1f5f9", borderRadius: 99, overflow: "hidden" }}>
              <div
                style={{
                  width: `${pct}%`,
                  height: "100%",
                  background: item.color || "#ea580c",
                  borderRadius: 99,
                  transition: "width 0.3s ease",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
