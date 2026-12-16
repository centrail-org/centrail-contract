import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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

const script = fileURLToPath(new URL("../scripts/sync-from-cli.mjs", import.meta.url));
const tracked = (file) => readFileSync(new URL("../schema/" + file, import.meta.url));

test("schema/ records its generator, source tarball and the hash of every generated file", () => {
  assert.equal(manifest.generatedBy, "scripts/sync-from-cli.mjs");
  assert.equal(manifest.name, "centrail");
  assert.match(manifest.tarball.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  assert.match(manifest.tarball.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(manifest.sha256).sort(), ["NOTICE", "examples.json", "wire.schema.json"]);
  for (const [file, hash] of Object.entries(manifest.sha256)) {
    assert.equal(createHash("sha256").update(tracked(file)).digest("hex"), hash, `${file} was edited by hand; regenerate it`);
  }
});

test("the generator writes and checks byte-identical files from a package tarball", (t) => {
  const root = mkdtempSync(join(tmpdir(), "centrail-sync-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pack = (dir, extra = "") => {
    const pkg = join(root, dir, "package");
    mkdirSync(join(pkg, "contract"), { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "centrail", version: manifest.version }));
    copyFileSync(new URL("../LICENSE", import.meta.url), join(pkg, "contract", "LICENSE"));
    for (const file of ["wire.schema.json", "examples.json", "NOTICE"]) writeFileSync(join(pkg, "contract", file), tracked(file));
    writeFileSync(join(pkg, "contract", "NOTICE"), extra, { flag: "a" });
    writeFileSync(join(pkg, "index.js"), "throw new Error('never run');\n");
    const tgz = join(root, dir + ".tgz");
    execFileSync("tar", ["-czf", tgz, "-C", join(root, dir), "package"]);
    return tgz;
  };
  const out = join(root, "out");
  mkdirSync(out);
  const run = (...args) => execFileSync(process.execPath, [script, ...args, "--out", out], { stdio: "pipe" });
  const tgz = pack("a");
  run("--write", tgz);
  for (const file of ["wire.schema.json", "examples.json", "NOTICE"]) assert.ok(readFileSync(join(out, file)).equals(tracked(file)), file);
  const written = JSON.parse(readFileSync(join(out, "source.json"), "utf8"));
  assert.deepEqual(written.sha256, manifest.sha256);
  assert.equal(written.tarball.sha256, createHash("sha256").update(readFileSync(tgz)).digest("hex"));
  run("--check", tgz);
  // A hand edit to a generated file fails the check.
  writeFileSync(join(out, "examples.json"), "\n", { flag: "a" });
  assert.throws(() => run("--check", tgz), /Generated files differ.*examples\.json/);
  run("--write", tgz);
  // Another tarball claiming the recorded version fails on integrity.
  assert.throws(() => run("--check", pack("b", "tampered\n")), /tarball integrity/);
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
