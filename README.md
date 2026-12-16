# centrail-contract

The [Centrail](https://centrail.org) CLI owns its outbound field definitions.
This repository mirrors its [JSON Schema](schema/wire.schema.json) and
[synthetic examples](schema/examples.json). It also provides validators and
TypeScript declarations for checking request bodies independently.

This reference matches the public files bundled with
[centrail@0.14.1](https://www.npmjs.com/package/centrail/v/0.14.1).
Check the [file hashes](schema/source.json) when comparing versions.
The [transparency center](https://centrail.org/docs/transparency) explains
the data fields and calculations.

Request body objects reject undeclared keys. The [privacy tests](test/allowlist.test.js)
exercise examples such as prompt, code and path fields. Transport headers can
include other keys. A schema checks a supplied payload's shape. It cannot
prove which payloads an executable actually sends or detect sensitive text
in every allowed string. Use `centrail sync --dry-run` to preview local
payloads and `centrail inspect` to check the local record of sent requests.

| Body | Route | `$defs` |
|---|---|---|
| Usage batch | `POST /api/cli/ingest` | `IngestBody` |
| Commit attribution and fates | `POST /api/cli/attribute` | `AttributeBody` |
| Pairing | `POST /api/cli/pair`, `/api/cli/pair/poll` | `PairBody`, `PairPollBody` |
| ccusage import | `POST /api/import` | `ImportBody` |
| Contract headers | every request | `RequestHeaders` |

`GET /api/cli/device` and `GET /api/cli/capabilities` send no body.

## Consent-gated fields

A field annotated `x-capability` requires both server support in
`GET /api/cli/capabilities` and an answer to the CLI's scope question.
Pass the resulting grants as `fields` to check capabilities. The CLI also
applies local preferences such as hiding repository names.

| Capability | Unlocks |
|---|---|
| `repo` | event `metadata` (repo identity, placement, session, branch, install id), repo keys, commit facts on fates, `facts` |
| `usage-extras` | event `speed`, `webSearchRequests` |
| `patch-id` | fate `patchId`, `branchPatchId` (hashes, never the diff) |
| `billing-route` | `billingProvider`, `serviceClass` (pi and gemini-cli only) |
| `match` | with `repo`, the server matches events and the CLI sends empty `attributions` |
| `moved-from` | previous GitHub key in `repos[].movedFrom` with a current `key` and `repo` |
| `pr-number` | positive `fates[].pullRequest` number for shipped commits |
| `folder-folds` | with `repo` and visible repository names, `folds[]` maps old folder identifiers to their destination |

## Use

The public distribution channel is the `centrail` CLI package. Inspect
`contract/wire.schema.json` and `contract/examples.json` inside the version
you are evaluating. The GitHub copy records its source and hashes.
This repository has no separate npm release. To exercise the validator
locally, run `npm ci --ignore-scripts` in a checkout and import the module
from the repository root.

```js
import { validateIngestBody, schema } from "./src/index.js";

validateIngestBody(body);                                // shape only
validateIngestBody(body, { fields: ["repo", "match"] }); // and only granted fields
// → { valid: true } | { valid: false, errors: [...] }
```

The [raw schema](schema/wire.schema.json) can also be read without running code.

## Refresh and verify

Start with a reviewed, extracted or installed `centrail` npm package.
Set `CLI_PACKAGE` to its directory containing `package.json` and `contract/`.
Run the check alone to detect a difference without writing. To review a
candidate, refresh first and inspect the complete diff.

```sh
npm ci --ignore-scripts
npm run reference -- --write "$CLI_PACKAGE"
npm run reference -- --check "$CLI_PACKAGE"
npm test
npm run typecheck
git status --short
git diff -- schema
```

The [importer](scripts/reference.mjs) reads only package metadata and the
named public files in `contract/`. It compares the Apache license, copies
the schema, examples and NOTICE byte for byte, then records SHA-256 digests.
It never executes CLI code or publishes files. Verify the package's origin
and integrity separately. Make field changes in the CLI and regenerate this
reference. Review permission changes, validator tests and declarations
before merging a reference refresh. See [historical differences](DISCREPANCIES.md) for how
server compatibility differs from the outbound rules.

### Verification of the published package

On December 15, 2026 we checked the archive against the npm registry's
SHA-512 integrity value. The schema, examples, notice and license matched
the mirror byte for byte. Only the recorded CLI version changed.

## Versioning

Match a reference to the exact CLI release and its file hashes. The
`centrail-wire` header (`1`) changes only for breaking wire changes.
Review field additions for consent and server compatibility. Treat a
tightening that rejects previously valid requests as a compatibility
change. The local validator package is marked private to prevent a separate
npm publication. Its sources and license remain public.

## License

Apache-2.0.
