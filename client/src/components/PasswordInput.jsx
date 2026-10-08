import { useState } from "react";

// Drop-in replacement for <input type="password" ...>: same props, plus an
// eye button that shows/hides what was typed. Keeps whatever className,
// style, id, value, onChange, autoComplete etc. the call site passes.
export default function PasswordInput({ style, ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <span style={{ position: "relative", display: "block", width: "100%" }}>
      <input
        {...props}
        type={shown ? "text" : "password"}
        style={{ ...style, width: "100%", boxSizing: "border-box", paddingRight: 42 }}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? "Hide password" : "Show password"}
        title={shown ? "Hide password" : "Show password"}
        tabIndex={-1}
        style={{
          position: "absolute",
          right: 6,
          top: "50%",
          transform: "translateY(-50%)",
          background: "none",
          border: "none",
          padding: 6,
          cursor: "pointer",
          color: "inherit",
          opacity: 0.65,
          lineHeight: 0,
        }}
      >
        {shown ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a18.5 18.5 0 0 1 5.06-5.94M9.9 4.24A9.1 9.1 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22" />
            <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </span>
  );
}
