import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// Keeps the small floating bars (Install / Notifications) out of the way:
// they hide while the keyboard is up and on the message pages, so they can
// never sit on top of the box someone is trying to type in (2026-10-06).
const NO_KEYBOARD = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "image"]);

function isTyping(el) {
  if (!el || !el.tagName) return false;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  return el.tagName === "INPUT" && !NO_KEYBOARD.has((el.type || "text").toLowerCase());
}

export default function KeyboardGuard() {
  const { pathname } = useLocation();

  useEffect(() => {
    document.body.classList.toggle("on-messages", /messages/.test(pathname));
  }, [pathname]);

  useEffect(() => {
    const on = (e) => {
      if (isTyping(e.target)) document.body.classList.add("kb-open");
    };
    const off = () => document.body.classList.remove("kb-open");
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => {
      document.removeEventListener("focusin", on);
      document.removeEventListener("focusout", off);
      document.body.classList.remove("kb-open", "on-messages");
    };
  }, []);

  return null;
}
