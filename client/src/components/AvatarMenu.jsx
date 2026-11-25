// Avatar menu (menu tidy-up, 2026-11-23): the person's initials in the top bar open Security, Subscription, Tools,
// Tutorials and Sign out, which used to be the "My account" group in the sidebar. While it is on the page, each
// page's own "Sign out" button in the top bar is hidden (it would be a second one).
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { initialsOf } from "../lib/theme.js";

export default function AvatarMenu({ name, roleLine, links, onSignOut, loginPath }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    // hide the page's own top-bar "Sign out" (the menu has one)
    const header = box.current?.closest(".dash-header");
    if (!header) return undefined;
    const marked = [];
    header.querySelectorAll(".dash-header-right button, .dash-header-right a").forEach((b) => {
      if (/^\s*(sign out|log out)\s*$/i.test(b.textContent || "")) {
        b.classList.add("vt-dup-signout");
        marked.push(b);
      }
    });
    const who = String(name || "").trim().toLowerCase();
    header.querySelectorAll(".dash-header-right > span, .dash-header-right > div").forEach((el) => {
      if (who && (el.textContent || "").trim().toLowerCase() === who) {
        el.classList.add("vt-dup-signout");
        marked.push(el);
      }
    });
    return () => marked.forEach((b) => b.classList.remove("vt-dup-signout"));
  }, [name]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="vt-me" ref={box}>
      <button type="button" className="vt-me-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="vt-avatar" aria-hidden="true">
          {initialsOf(name)}
        </span>
        <span className="vt-me-name">{name}</span>
        <span aria-hidden="true" className="vt-me-chev">
          â–¾
        </span>
      </button>
      {open && (
        <div className="vt-me-menu" role="menu">
          {roleLine && <div className="vt-me-role">{roleLine}</div>}
          {links.map((l) => (
            <Link key={l.to} to={l.to} role="menuitem" onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
          <button
            type="button"
            role="menuitem"
            className="vt-me-out"
            onClick={() => {
              setOpen(false);
              onSignOut();
              navigate(loginPath);
            }}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
