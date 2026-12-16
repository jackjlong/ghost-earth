import type { ButtonHTMLAttributes, ReactNode } from "react";

interface DraftingPanelProps {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}

export function DraftingPanel({ children, className = "", ariaLabel }: DraftingPanelProps) {
  return (
    <section
      className={`ge-instrument ge-corner-ticks ${className}`.trim()}
      aria-label={ariaLabel}
    >
      {children}
    </section>
  );
}

interface InstrumentButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  variant?: "default" | "primary" | "ghost" | "icon";
}

export function InstrumentButton({
  active = false,
  variant = "default",
  className = "",
  type = "button",
  ...rest
}: InstrumentButtonProps) {
  const variantClass =
    variant === "primary"
      ? "ge-btn--primary"
      : variant === "ghost"
        ? "ge-btn--ghost"
        : variant === "icon"
          ? "ge-btn--icon"
          : "";
  const activeClass = active ? "ge-btn--active" : "";

  return (
    <button
      type={type}
      className={`ge-btn ${variantClass} ${activeClass} ${className}`.trim()}
      {...rest}
    />
  );
}

interface HairlineDividerProps {
  label?: string;
}

export function HairlineDivider({ label }: HairlineDividerProps) {
  if (!label) {
    return (
      <hr
        style={{
          border: 0,
          borderTop: "1px solid var(--border-hairline)",
          margin: "8px 0",
        }}
      />
    );
  }
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        margin: "4px 0",
      }}
    >
      <span className="ge-label-kicker">{label}</span>
      <span
        style={{
          flex: 1,
          height: 1,
          background: "var(--border-hairline)",
        }}
      />
    </div>
  );
}

interface ToggleRowProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  swatchClassName?: string;
}

export function ToggleRow({
  id,
  label,
  description,
  checked,
  onChange,
  swatchClassName,
}: ToggleRowProps) {
  return (
    <label
      htmlFor={id}
      style={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 10,
        cursor: "pointer",
        padding: "4px 0",
      }}
    >
      <span style={{ display: "flex", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
        {swatchClassName ? (
          <span
            className={`ge-swatch ${swatchClassName}`}
            style={{ marginTop: 4 }}
            aria-hidden="true"
          />
        ) : null}
        <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: "0.78rem", color: "var(--text-primary)" }}>{label}</span>
          {description ? (
            <span style={{ fontSize: "0.69rem", color: "var(--text-secondary)", lineHeight: 1.3 }}>
              {description}
            </span>
          ) : null}
        </span>
      </span>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{
          accentColor: "#c8a46e",
          marginTop: 2,
          width: 15,
          height: 15,
          flexShrink: 0,
          cursor: "pointer",
        }}
      />
    </label>
  );
}
