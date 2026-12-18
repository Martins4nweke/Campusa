// The front page (2026-11-17): a plain sign-in door, with no description of Campusa's features. Campusa is offered
// to institutions in Nigeria only for now (see Terms). Links that work without an account stay as they were: meeting
// guest links, exam and lecture codes, admission applications.
// 2026-11-27: an "About Campusa" link opens /about (the features and tools page, pages/Home.jsx).
import { useState } from "react";
import Brand from "../components/Brand.jsx";
import "./FrontDoor.css";

export default function FrontDoor() {
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState("");
  const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  return (
    <main className="door">
      <div className="door-card">
        <Brand size={30} />
        <p className="door-sub">Sign in with your university account</p>
        <div className="door-actions">
          <a className="door-btn primary" href="/staff/login">
            Staff sign in
          </a>
          <a className="door-btn" href="/student/login">
            Student sign in
          </a>
          <button type="button" className="door-btn" onClick={() => setJoining((x) => !x)} aria-expanded={joining}>
            Join with a code
          </button>
        </div>
        <a className="door-about" href="/about">
          About Campusa: features and tools →
        </a>
        {joining && (
          <div className="door-join">
            <a className="door-link" href="/join">
              I have an exam code →
            </a>
            <a className="door-link" href="/lecture">
              I have a lecture code →
            </a>
            <form
              className="door-meet"
              onSubmit={(e) => {
                e.preventDefault();
                if (clean) window.location.href = `/meet/${encodeURIComponent(clean)}`;
              }}
            >
              <label htmlFor="door-meet-code">Meeting code</label>
              <span>
                <input id="door-meet-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. K4SQ6BFZ" autoComplete="off" maxLength={14} />
                <button type="submit" className="door-btn primary" disabled={!clean}>
                  Join
                </button>
              </span>
            </form>
          </div>
        )}
        <p className="door-foot">
          Available to institutions in South Africa · <a href="/terms">Terms</a>
        </p>
      </div>
    </main>
  );
}
