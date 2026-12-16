// POST /api/cli/replays: hashed IDs, timestamps and copied token counts only.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateReplayBody } from "../src/index.js";

const ref = (n, at) => ({ idHash: String(n).repeat(64).slice(0, 64), at });
const body = () => ({
  version: 1,
  harness: "codex",
  pairs: [{
    original: ref("a", "2026-12-01T10:00:00.000Z"),
    copy: ref("b", "2026-12-02T10:00:00.000Z"),
    input: 120, output: 30, cacheRead: 900, cacheCreation: 0,
  }],
});

describe("ReplayBody", () => {
  it("accepts a pair of hashed references", () => {
    assert.deepEqual(validateReplayBody(body()), { valid: true });
  });
  it("needs repo and device-replay-v1 granted", () => {
    assert.equal(validateReplayBody(body(), { fields: ["repo", "device-replay-v1"] }).valid, true);
    assert.equal(validateReplayBody(body(), { fields: ["repo"] }).valid, false);
    assert.equal(validateReplayBody(body(), { fields: ["device-replay-v1"] }).valid, false);
    assert.equal(validateReplayBody(body(), { fields: [] }).valid, false);
  });
  for (const [what, mutate] of [
    ["a raw event id", (b) => { b.pairs[0].copy.idHash = "msg_01ABC"; }],
    ["uppercase hex", (b) => { b.pairs[0].original.idHash = "A".repeat(64); }],
    ["a time without milliseconds", (b) => { b.pairs[0].copy.at = "2026-12-02T10:00:00Z"; }],
    ["an unknown harness", (b) => { b.harness = "cursor"; }],
    ["an empty pair list", (b) => { b.pairs = []; }],
    ["a transcript path", (b) => { b.pairs[0].path = "/Users/jane/.codex/sessions/x.jsonl"; }],
    ["a model name", (b) => { b.pairs[0].copy.model = "gpt-5"; }],
    ["a prompt", (b) => { b.prompt = "PRIVATE_PROMPT"; }],
    ["a negative count", (b) => { b.pairs[0].input = -1; }],
  ]) {
    it(`rejects ${what}`, () => {
      const b = body();
      mutate(b);
      assert.equal(validateReplayBody(b).valid, false);
    });
  }
});
