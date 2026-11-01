// Self-check for the payment helpers: node scripts/paymentsCheck.mjs
import assert from "node:assert/strict";
import crypto from "node:crypto";
process.env.PAYSTACK_SECRET_KEY = "sk_test_x";
process.env.USD_NGN_RATE = "1500";
const { amountMinor, planUsd, planDays, validSignature, gateway } = await import("../src/lib/payments.js");
assert.equal(amountMinor(12, "NGN"), 1800000); // 12 x 1500 = 18,000 naira = 1,800,000 kobo
assert.equal(amountMinor(12, "USD"), 1200);
assert.equal(planUsd("lecturer", "monthly"), 12);
assert.equal(planUsd("lecturer", "annual"), 115);
assert.equal(planUsd("student", "monthly"), 4);
assert.equal(planUsd("nobody", "monthly"), null);
assert.equal(planDays("annual"), 365);
assert.equal(planDays("monthly"), 30);
const body = Buffer.from('{"event":"charge.success","data":{"reference":"r1","amount":1}}');
const sig = crypto.createHmac("sha512", "sk_test_x").update(body).digest("hex");
assert.equal(validSignature(body, sig), true);
assert.equal(validSignature(body, sig.replace(/.$/, "0")), false);
assert.equal(validSignature(body, undefined), false);
assert.equal(gateway().configured, true);
console.log("payment checks passed");