// The only way schema/ changes: generated from a published centrail CLI
// package. Reads package.json and the named public files under contract/,
// never runs CLI code, never publishes.
//
//   node scripts/sync-from-cli.mjs --write <version | centrail-x.y.z.tgz>
//   node scripts/sync-from-cli.mjs --check [<version | centrail-x.y.z.tgz>]
//
// --check defaults to the version recorded in schema/source.json, fetches
// that exact tarball, requires its integrity to equal the recorded one and
// every generated file to be byte-identical. --out <dir> writes or checks
// another directory (tests).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = "Usage: npm run sync -- (--write <version|tarball> | --check [<version|tarball>]) [--out <dir>]";
const FILES = ["wire.schema.json", "examples.json", "NOTICE"];
const SEMVER = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/;

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const out = outAt >= 0 ? resolve(args.splice(outAt, 2)[1] ?? "") : fileURLToPath(new URL("../schema/", import.meta.url));
const [mode, given, ...extra] = args;
if (!["--check", "--write"].includes(mode) || extra.length || (mode === "--write" && !given)) throw new Error(USAGE);

const recorded = existsSync(join(out, "source.json")) ? JSON.parse(readFileSync(join(out, "source.json"), "utf8")) : undefined;
const spec = given ?? recorded?.version;
if (!spec) throw new Error("No version given and none recorded in source.json. " + USAGE);

const regular = (file) => {
  if (!lstatSync(file).isFile()) throw new Error("Expected a regular file: " + file);
  return readFileSync(file);
};
const digest = (algorithm, bytes, encoding = "hex") => createHash(algorithm).update(bytes).digest(encoding);

const work = mkdtempSync(join(tmpdir(), "centrail-contract-"));
try {
  // 1. The tarball: a local file, or the exact version from the registry.
  let tarball;
  if (spec.endsWith(".tgz")) {
    tarball = resolve(spec);
  } else {
    if (!SEMVER.test(spec)) throw new Error(`Not a version or .tgz: ${spec}`);
    const npm = process.env.npm_execpath;
    const cmd = npm ? process.execPath : "npm";
    const pre = npm ? [npm] : [];
    execFileSync(cmd, [...pre, "pack", `centrail@${spec}`, "--pack-destination", work, "--silent"], { stdio: ["ignore", "ignore", "inherit"] });
    const [name] = readdirSync(work).filter((f) => f.endsWith(".tgz"));
    if (!name) throw new Error(`npm pack produced no tarball for centrail@${spec}`);
    tarball = join(work, name);
  }
  const bytes = regular(tarball);
  const integrity = "sha512-" + digest("sha512", bytes, "base64");

  // 2. Extract only the named members; nothing else in the archive is read.
  const members = ["package/package.json", "package/contract/LICENSE", ...FILES.map((f) => "package/contract/" + f)];
  const unpacked = join(work, "x");
  mkdirSync(unpacked);
  execFileSync("tar", ["-xzf", tarball, "-C", unpacked, ...members], { stdio: ["ignore", "ignore", "inherit"] });
  const root = join(unpacked, "package");
  const { name, version } = JSON.parse(regular(join(root, "package.json")));
  if (name !== "centrail" || typeof version !== "string" || !SEMVER.test(version)) throw new Error("Expected a centrail CLI package");
  if (!spec.endsWith(".tgz") && version !== spec) throw new Error(`Asked for centrail@${spec}, got ${version}`);
  if (!regular(join(root, "contract", "LICENSE")).equals(readFileSync(new URL("../LICENSE", import.meta.url)))) {
    throw new Error("Unexpected contract license");
  }

  // 3. The generated files: the three public files byte for byte, plus the
  // provenance record.
  const files = new Map();
  const sha256 = {};
  for (const file of FILES) {
    const data = regular(join(root, "contract", file));
    if (file.endsWith(".json")) JSON.parse(data);
    files.set(file, data);
    sha256[file] = digest("sha256", data);
  }
  const source = {
    generatedBy: "scripts/sync-from-cli.mjs",
    name, version,
    tarball: { integrity, sha256: digest("sha256", bytes) },
    sha256,
  };
  files.set("source.json", Buffer.from(JSON.stringify(source, null, 2) + "\n"));

  if (mode === "--check") {
    if (recorded && recorded.version === version && recorded.tarball?.integrity !== integrity) {
      throw new Error(`centrail@${version} tarball integrity ${integrity} differs from the recorded ${recorded.tarball?.integrity}`);
    }
    const differ = [...files].filter(([file, data]) => !existsSync(join(out, file)) || !regular(join(out, file)).equals(data)).map(([f]) => f);
    if (differ.length) throw new Error(`Generated files differ from centrail@${version}: ${differ.join(", ")}. Regenerate with npm run sync -- --write ${version}`);
    console.log(`schema/ matches what centrail@${version} generates.`);
  } else {
    for (const [file, data] of files) writeFileSync(join(out, file), data);
    console.log(`Generated schema/ from centrail@${version} (${integrity}).`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
