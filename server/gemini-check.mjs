import "dotenv/config";
const key = (process.env.GEMINI_API_KEY || "").trim();
const model = process.env.GEMINI_MODEL || "gemini-3.6-flash";
console.log("GEMINI_API_KEY:", key ? "set (" + key.length + " characters)" : "NOT SET");
console.log("Model in use:", model);
if (!key) process.exit(0);
const root = "https://generativelanguage.googleapis.com/v1beta";
let r = await fetch(root + "/models?pageSize=100&key=" + encodeURIComponent(key));
let body = await r.json().catch(() => ({}));
console.log("List models:", r.status, body.error ? body.error.message : "OK");
if (body.models) {
  const names = body.models.filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m) => m.name.replace("models/", ""));
  console.log("Models your key can use:\n  " + names.filter((n) => /flash|pro/.test(n)).join("\n  "));
  console.log("Your model is available:", names.includes(model));
}
const t = Date.now();
r = await fetch(root + "/models/" + model + ":generateContent?key=" + encodeURIComponent(key), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Reply with the word OK." }] }] }) });
body = await r.json().catch(() => ({}));
console.log("Test call:", r.status, (Date.now() - t) + " ms", body.error ? body.error.message : "OK");
