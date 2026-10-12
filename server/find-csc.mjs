import { pool } from "./src/db/pool.js";
const r = await pool.query(`
  SELECT s.full_name, s.email, d.name AS department, i.name AS institution
  FROM staff s
  JOIN institutions i ON i.id = s.institution_id
  LEFT JOIN departments d ON d.id = s.department_id
  WHERE (i.name ILIKE '%christford%' OR i.short_name ILIKE '%CFU%')
    AND (d.name ILIKE '%computer%' OR d.short_code ILIKE 'CSC%')
  ORDER BY s.full_name`);
console.table(r.rows);
await pool.end();
