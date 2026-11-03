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
    if (!getActiveDept(staff.id) || !data.departments.some((d) => d.id === getActiveDept(staff.id))) {
      setActiveDept(staff.id, data.departments[0].id);
      setActiveId(data.departments[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!data || !data.enabled || !data.departments.length) return null;
  const active = data.departments.find((d) => d.id === activeId) || data.departments[0];
  const logo = active.logoPath || (data.institution && data.institution.logoPath);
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
        {data.institution && <small>Part of {data.institution.name}</small>}
      </div>
      {data.departments.length > 1 && (
        <select value={active.id} onChange={(e) => choose(e.target.value)} aria-label="Working as department">
          {data.departments.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
      )}
      {data.canManage && <Link className="dept-brand-edit" to="/staff/department-brand">Edit</Link>}
    </div>
  );
}