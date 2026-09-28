export default function Brand({ size = 22 }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <path
          d="M16 6C9 6 3.5 11 2 16c1.5 5 7 10 14 10s12.5-5 14-10C28.5 11 23 6 16 6Z"
          stroke="var(--signal)"
          strokeWidth="2.4"
        />
        <circle cx="16" cy="16" r="5" fill="var(--signal)" />
        <line x1="16" y1="12.2" x2="16" y2="19.8" stroke="var(--paper)" strokeWidth="1.1" strokeLinecap="round" />
      </svg>
      <span style={{ fontFamily: "var(--serif)", fontWeight: 700, fontSize: size * 0.8 }}>
        Varsitor
      </span>
    </div>
  );
}
