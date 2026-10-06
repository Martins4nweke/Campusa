// Password rules (2026-10-06 security pass). One place that decides whether a
// new password is acceptable - used when someone signs up or resets a password.
// Existing passwords are NOT affected; they are only checked when changed.

const COMMON = new Set(`password password1 password12 password123 password1234 passw0rd p@ssw0rd p@ssword
123456 1234567 12345678 123456789 1234567890 0123456789 987654321 1q2w3e4r 1q2w3e4r5t qwerty qwerty123 qwertyuiop
qwerty1234 asdfgh asdfghjkl zxcvbnm abc123 abcd1234 abcdefgh iloveyou welcome welcome1 welcome123 admin admin123
administrator letmein monkey dragon football baseball master login princess sunshine shadow superman trustno1
changeme changeme123 default guest test test123 testing123 student student123 lecturer lecturer123 teacher
university university1 varsitor varsitor123 nigeria nigeria123 naija naija123 lagos123 godisgood godislove
jesus123 blessed blessing1 blessing123 chinedu chiamaka 11111111 00000000 12341234 11223344 aaaaaaaa
passw0rd1 pass1234 pass12345 mypassword mypassword1 secret secret123 qazwsx qazwsxedc iloveyou1 love1234`
  .split(/\s+/).filter(Boolean));

// Returns a plain-English problem, or null when the password is fine.
export function passwordProblem(password, { email, name, matric, minLength = 10 } = {}) {
  const p = String(password ?? "");
  if (p.length < minLength) return `Password must be at least ${minLength} characters.`;
  if (p.length > 200) return "Password is too long (200 characters at most).";
  const lower = p.toLowerCase();
  if (COMMON.has(lower) || COMMON.has(lower.replace(/[^a-z0-9]/g, ""))) {
    return "That password is too common and easy to guess. Choose something less obvious.";
  }
  if (/^(.)\1+$/.test(p)) return "Password can't be one character repeated.";
  const letters = lower.replace(/[^a-z]/g, "");
  const digits = lower.replace(/[^0-9]/g, "");
  if (!letters && digits.length) {
    if ("01234567890123456789".includes(digits) || "98765432109876543210".includes(digits) || /^(\d{1,3})\1+$/.test(digits)) {
      return "That password is a simple number pattern. Mix in letters and make it less predictable.";
    }
  }
  if (new Set(lower).size < 4) return "Password is too repetitive. Use more different characters.";
  const personal = [];
  if (email) personal.push(String(email).split("@")[0]);
  if (name) String(name).split(/\s+/).forEach((w) => personal.push(w));
  if (matric) personal.push(String(matric));
  for (const w of personal) {
    const x = String(w).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (x.length >= 4 && lower.replace(/[^a-z0-9]/g, "").includes(x)) {
      return "Password shouldn't contain your name, email or matric number.";
    }
  }
  return null;
}
