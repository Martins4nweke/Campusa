-- 1) Why does PLU/CSC/2023/003 see "fees not set"? Run this and read the row.
SELECT s.matric_number, s.department_id, d.name AS department, s.current_level,
       (SELECT string_agg(f.level || 'L = ' || f.amount, ', ' ORDER BY f.level)
          FROM school_fee_schedule f WHERE f.department_id = s.department_id) AS fees_set_for_department
FROM students s LEFT JOIN departments d ON d.id = s.department_id
WHERE s.matric_number = 'PLU/CSC/2023/003';
-- department NULL  -> student record has no department (older admission).
-- current_level NULL or a level missing from fees_set_for_department -> set that level's fee, or fix the student's level.

-- 2) Fill missing departments from the matric number (PLU/CSC/... -> department short code CSC). Review first, then run.
UPDATE students s SET department_id = d.id
FROM departments d
WHERE s.department_id IS NULL AND d.institution_id = s.institution_id
  AND upper(d.short_code) = upper(split_part(s.matric_number, '/', 2));

-- 3) One-off: give students already marked fee-exempt a confirmed, exempted record for the current term,
--    so they appear in the Accounts records now (new exemptions do this automatically).
INSERT INTO semester_registrations (institution_id, student_id, matric_number, academic_session_id, term, status, exempted, confirmed_at)
SELECT s.institution_id, s.id, s.matric_number, a.id, a.current_term, 'confirmed', true, now()
FROM students s JOIN academic_sessions a ON a.institution_id = s.institution_id AND a.is_current AND a.current_term IS NOT NULL
WHERE s.registration_fee_exempt
ON CONFLICT (student_id, academic_session_id, term)
DO UPDATE SET status = 'confirmed', exempted = true, confirmed_at = now()
WHERE semester_registrations.status <> 'confirmed';
