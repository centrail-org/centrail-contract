import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import examples from "../schema/examples.json" with { type: "json" };
import manifest from "../schema/source.json" with { type: "json" };
import { validateAttributeBody } from "../src/index.js";

test("the public guide identifies the exact CLI version in the mirror", () => {
  const guide = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const published = `[centrail@${manifest.version}](https://www.npmjs.com/package/centrail/v/${manifest.version})`;
  assert.ok(guide.includes(published), `Update README.md to link ${published}`);
});

test("the installed package check requires byte-identical public files", (t) => {
  const root = mkdtempSync(join(tmpdir(), "centrail-reference-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "contract");
  mkdirSync(dir);
  const check = () => execFileSync(process.execPath, [
    fileURLToPath(new URL("../scripts/reference.mjs", import.meta.url)), "--check", root,
  ], { stdio: "pipe" });
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "centrail", version: manifest.version }));
  copyFileSync(new URL("../LICENSE", import.meta.url), join(dir, "LICENSE"));
  for (const file of ["wire.schema.json", "examples.json", "NOTICE"]) {
    copyFileSync(new URL("../schema/" + file, import.meta.url), join(dir, file));
  }
  check();
  writeFileSync(join(dir, "examples.json"), "\n", { flag: "a" });
  assert.throws(check, /Reference differs.*examples.json/);
});

for (const [key, fields] of [
  ["attribute", ["repo", "moved-from", "pr-number"]],
  ["folderFolds", ["repo", "folder-folds"]],
]) {
  test(`the CLI ${key} example needs each negotiated capability`, () => {
    const body = examples[key];
    assert.deepEqual(validateAttributeBody(body, { fields }), { valid: true });
    for (const omitted of fields) {
      const result = validateAttributeBody(body, { fields: fields.filter((field) => field !== omitted) });
      assert.equal(result.valid, false, omitted);
      assert.ok(result.errors.some((error) => error.endsWith(`requires capability "${omitted}"`)));
    }
  });
}

test("a move requires a current GitHub key and only shipped work can carry a PR number", () => {
  const body = structuredClone(examples.attribute);
  delete body.repos[0].key;
  assert.equal(validateAttributeBody(body).valid, false);
  const draft = structuredClone(examples.attribute);
  draft.fates[0].fate = "in_flight";
  assert.equal(validateAttributeBody(draft).valid, false);
});
