// Only read approved public data files from the package. Never import CLI code.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [mode, directory, ...extra] = process.argv.slice(2);
if (!["--check", "--write"].includes(mode) || !directory || extra.length) {
  throw new Error("Usage: npm run reference -- (--check | --write) <extracted-package-directory>");
}

const readRegularFile = (file) => {
  if (!lstatSync(file).isFile()) throw new Error("Expected a regular file: " + file);
  return readFileSync(file);
};

const root = resolve(directory);
const { name, version } = JSON.parse(readRegularFile(join(root, "package.json")));
if (name !== "centrail" || typeof version !== "string" || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version)) {
  throw new Error("Expected an extracted centrail CLI package");
}
const source = join(root, "contract");
if (!lstatSync(source).isDirectory()) throw new Error("Expected a contract directory");
const license = readRegularFile(join(source, "LICENSE"));
if (!license.equals(readFileSync(new URL("../LICENSE", import.meta.url)))) throw new Error("Unexpected contract license");

const files = new Map();
const sha256 = {};
for (const file of ["wire.schema.json", "examples.json", "NOTICE"]) {
  const bytes = readRegularFile(join(source, file));
  if (file.endsWith(".json")) JSON.parse(bytes);
  files.set(file, bytes);
  sha256[file] = createHash("sha256").update(bytes).digest("hex");
}
files.set("source.json", Buffer.from(JSON.stringify({ name, version, sha256 }, null, 2) + "\n"));

const target = fileURLToPath(new URL("../schema/", import.meta.url));
for (const [file, bytes] of files) {
  const path = join(target, file);
  if (existsSync(path) && readRegularFile(path).equals(bytes)) continue;
  if (mode === "--check") throw new Error(`Reference differs from centrail@${version}: ${file}`);
  writeFileSync(path, bytes);
}
console.log(`Reference matches the supplied centrail@${version} package.`);
