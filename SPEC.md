# LockGuard — V0.1 specification (approved)

## Objective
Help maintainers review risk signals in npm dependency updates before merging a PR. Compare two npm package-lock.json files (lockfileVersion 2/3). This is a metadata reviewer, not a vulnerability scanner or malware detector.

## Scope and acceptance criteria
- Run without a network connection, third-party dependencies, API keys, or installation of the dependencies being inspected.
- Read two validated JSON lockfiles and identify new/removed/changed packages by lockfile path. Ignore root package and local workspace link-only records; reject unsupported versions.
- Report new or updated packages that advertise install scripts; changed integrity for an otherwise unchanged version; lost previously recorded integrity; changes in resolved source origin/protocol, and newly observed non-default sources (including new dependencies). Distinguish evidence from warnings; never describe a flagged package as malware.
- Deterministic human-readable report. Exit 0 for no findings, 1 for review findings, 2 for invalid input or read errors. Do not output URL credentials/query strings; sanitize untrusted text/control characters before output.
- A standalone GitHub Action runs the same comparison on supplied before/after paths and writes a job summary. The calling workflow supplies snapshots; an example shows how to safely compare a PR without running PR code or install scripts.

## Stack and commands
Node.js 24 standard library (installed on dev machine); no npm dependencies. `node src/lockguard.mjs before.json after.json`; `node --test`; `node --check src/lockguard.mjs`. CI pins runtime and any external action by immutable commit.

## Structure and style
`src/lockguard.mjs` pure comparison plus CLI; `test/lockguard.test.mjs` with built-in node:test and strict assertions; `action.yml` shared entrypoint; `README.md`, sample fixture pair, `LICENSE`, `CHANGELOG.md`. Plain functions and named findings, e.g. `{code: 'integrity-changed', path: 'node_modules/example'}`. No generalized framework.

## Testing
Write failing tests first. Cover clean update, additions/removals, script flags, same-version integrity change, lost integrity, origin change, valid workspace links, malformed and unsupported input, unsafe characters and credential-bearing URLs. Exercise CLI exit statuses and output on test fixtures and a public real-world lockfile where feasible. Verify Action configuration; do not claim remote CI success until actually run.

## Boundaries
Always: keep inputs local, treat lockfile content as data, run tests, document false positives and limits. Changes adding dependencies, telemetry or network access require design review. Never execute imported package scripts or send lockfiles to external services. Never guarantee security.

## Deferred
Advisory database, package provenance, other ecosystems, GitHub App, telemetry, automatic remediation.

## References
https://github.com/npm/cli/blob/latest/docs/lib/content/configuring-npm/package-lock-json.md
https://docs.github.com/en/actions/how-tos/create-and-publish-actions/publish-in-github-marketplace
https://docs.github.com/en/actions/reference/security/secure-use
