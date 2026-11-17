// The Ossevia logo, drawn in the page (same drawing as public/medvr-mark.svg) so it shows even with no network:
// it is code, not a separate picture file to fetch. Used by the staff and student side menus.
export default function OsseviaMark({ size = 20, className = "", style }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width={size} height={size} className={className} style={style} aria-hidden="true" focusable="false">
      <rect width="256" height="256" rx="56" fill="#16303a" />
      <path d="M128 38 A90 90 0 1 0 218 128" fill="none" stroke="#3fb99a" strokeWidth="22" strokeLinecap="round" />
      <path d="M218 128 A90 90 0 0 0 128 38" fill="none" stroke="#d9a441" strokeWidth="22" strokeLinecap="round" />
      <rect x="117" y="83" width="22" height="90" rx="6" fill="#f4f7f5" />
      <rect x="83" y="117" width="90" height="22" rx="6" fill="#f4f7f5" />
    </svg>
  );
}
