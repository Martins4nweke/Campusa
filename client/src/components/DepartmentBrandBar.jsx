import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BRAND_CHANGED, brandApi, getActiveDept, getMineCache, setActiveDept, setMineCache } from "../lib/departmentBrand.js";
import { logoSrc } from "../lib/useInstitutionLogo.js";
import { getStoredStaff } from "../lib/staffApi.js";
import "./DepartmentBrandBar.css";

// In the staff page header, for an institution that switched on department branding (The Church):
// the department's logo and name, "Part of <institution>", and a switch when a person belongs to more than one department.
export default function DepartmentBrandBar() {
  const staff = getStoredStaff() || {};
  const [data, setData] = useState(() => getMineCache(staff.id));
  const [activeId, setActiveId] = useState(() => getActiveDept(staff.id));
  const [failed, setFailed] = useState("");

  useEffect(() => {
    if (!staff.id) return undefined;
    let dead = false;
    const load = () =>
      brandApi
        .mine()
        .then((d) => {
          setMineCache(staff.id, d);
          if (!dead) setData(d);
        })
        .catch(() => {});
    if (!getMineCache(staff.id)) load();
    const again = () => load();
    window.addEventListener(BRAND_CHANGED, again);
    return () => {
      dead = true;
      window.removeEventListener(BRAND_CHANGED, again);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Remember the department that is being shown, so a meeting started now is branded with it too.
  useEffect(() => {
    if (!staff.id || !data || !data.enabled || !data.departments.length) return;
    if (data.homeBranded === false) {
      // This person works at another institution: they stay as themselves until they choose a department.
      const stored = getActiveDept(staff.id);
      if (stored && !data.departments.some((d) => d.id === stored)) {
        setActiveDept(staff.id, "");
        setActiveId("");
      }
      return;
    }
    if (!getActiveDept(staff.id) || !data.departments.some((d) => d.id === getActiveDept(staff.id))) {
      setActiveDept(staff.id, data.departments[0].id);
      setActiveId(data.departments[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!data || !data.enabled || !data.departments.length) return null;
  const ownName = staff.institutionShort || staff.institutionName || "My institution";
  const list = data.homeBranded === false ? [{ id: "", name: ownName, plain: true }, ...data.departments] : data.departments;
  const active = list.find((d) => d.id === activeId) || list[0];
  const logo = active.plain ? null : active.logoPath || active.parentLogoPath || (data.institution && data.institution.logoPath);
  const src = logo ? logoSrc(logo) : null;

  function choose(id) {
    setActiveId(id);
    setActiveDept(staff.id, id);
    window.dispatchEvent(new Event("varsitor-dept-change"));
  }

  return (
    <div className="dept-brand" aria-label="Department">
      {src && failed !== src && <img src={src} alt="" onError={() => setFailed(src)} />}
      <div className="dept-brand-text">
        <strong>{active.name}</strong>
        {!active.plain && (active.parent || data.institution) && <small>Part of {active.parent || data.institution.name}</small>}
      </div>
      {list.length > 1 && (
        <select value={active.id} onChange={(e) => choose(e.target.value)} aria-label="Working as department">
          {list.map((d) => (
            <option key={d.id || "own"} value={d.id}>{d.name}</option>
          ))}
        </select>
      )}
      {!active.plain && active.own === false && (
        <button type="button" className="dept-brand-edit" onClick={() => { if (window.confirm(`Leave ${active.name}?`)) brandApi.leave(active.id).then(() => { choose(""); brandApi.mine().then((d) => { setMineCache(staff.id, d); setData(d); }).catch(() => {}); }).catch(() => {}); }}>Leave</button>
      )}
      {data.canManage && <Link className="dept-brand-edit" to="/staff/department-brand">Edit</Link>}
    </div>
  );
}