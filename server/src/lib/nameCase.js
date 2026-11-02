// Proper capitalisation for people's names (2026-11-02): "ADEGBILE MIRACLE BUKOLA" and "akudike nkemjika" both become
// "Adegbile Miracle Bukola" / "Akudike Nkemjika". Hyphens and apostrophes start a new capital (Okon-Bassey, O'Neil).
export function properName(s) {
  return String(s || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/(^|[\s'’-])([a-zà-ÿ])/g, (_, sep, ch) => sep + ch.toUpperCase());
}