// Usage records (2026-10-12): lets the platform admin see, per institution, how much AI
// (Gemini) has been used. Nothing here can break a request: recording is fire-and-forget
// and every failure is swallowed (logged only).
//
// The institution is carried to the Gemini wrapper with AsyncLocalStorage, so the few
// places that call the AI only need to wrap the call in withUsage({ ... }, () => ...).
import { AsyncLocalStorage } from "node:async_hooks";
import { pool } from "../db/pool.js";

const store = new AsyncLocalStorage();

// ctx: { institutionId, kind: "question_generation" | "essay_grade" | "assignment_grade", refId? }
export const withUsage = (ctx, fn) => store.run(ctx, fn);

let ready = null;
export function ensureUsageTables() {
  if (!ready) {
    ready = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS ai_usage (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        institution_id UUID,
        kind           TEXT NOT NULL,
        ref_id         TEXT,
        model          TEXT,
        input_tokens   INTEGER NOT NULL DEFAULT 0,
        output_tokens  INTEGER NOT NULL DEFAULT 0,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS ai_usage_inst_idx ON ai_usage (institution_id, created_at)");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS plan TEXT");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS plan_billing TEXT NOT NULL DEFAULT 'monthly'");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS plan_ends_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS plan_started_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS plan_grace_from TIMESTAMPTZ DEFAULT now()");
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

// Any other paid call (Claude "Make 3D-ready", speech, voice interpreter): kind, model, tokens in/out, or units
// (a speech session counts 1). The institution comes from the context if not given; Study accounts have none.
export function recordUsage({ institutionId, kind, model, input = 0, output = 0, refId }) {
  try {
    const ctx = store.getStore() || {};
    ensureUsageTables()
      .then(() =>
        pool.query(
          "INSERT INTO ai_usage (institution_id, kind, ref_id, model, input_tokens, output_tokens) VALUES ($1,$2,$3,$4,$5,$6)",
          [institutionId || ctx.institutionId || null, kind, refId ? String(refId) : null, model || null, Number(input) || 0, Number(output) || 0]
        )
      )
      .catch((err) => console.error("Usage not recorded:", err.message));
  } catch (err) {
    console.error("Usage not recorded:", err.message);
  }
}

// Called by the Gemini wrapper after every successful call.
export function recordAiCall(usageMetadata, model) {
  try {
    const ctx = store.getStore() || {};
    ensureUsageTables()
      .then(() =>
        pool.query(
          "INSERT INTO ai_usage (institution_id, kind, ref_id, model, input_tokens, output_tokens) VALUES ($1,$2,$3,$4,$5,$6)",
          [
            ctx.institutionId || null,
            ctx.kind || "other",
            ctx.refId ? String(ctx.refId) : null,
            model || null,
            Number(usageMetadata?.promptTokenCount) || 0,
            (Number(usageMetadata?.candidatesTokenCount) || 0) + (Number(usageMetadata?.thoughtsTokenCount) || 0),
          ]
        )
      )
      .catch((err) => console.error("AI usage not recorded:", err.message));
  } catch (err) {
    console.error("AI usage not recorded:", err.message);
  }
}
