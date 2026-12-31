# LockGuard

**Review npm lockfile changes before merging, without running a single dependency.**

LockGuard compares two npm `package-lock.json` snapshots and surfaces metadata changes worth a human review. It is an offline, dependency-free Node.js CLI and a GitHub Action. It makes no network requests and never installs dependencies.

## Quick start

Requires Node.js 24. From this checkout:

```sh
node src/lockguard.mjs examples/before.json examples/after.json
```

Expected output (synthetic demonstration):

```text
# LockGuard dependency review

Added: 1 · Removed: 0 · Changed: 2
Review findings: 3

- `node_modules/demo-core`: Recorded integrity changed without a version change; verify the artifact.
- `node_modules/demo-new`: Install script declared by a new or changed package; inspect before running.
- `node_modules/demo-util`: Resolved source changed (protocol or host/port); verify the new source.
```

Replace the two example paths with your own before/after `package-lock.json` snapshots. Exit codes: `0` no supported signals, `1` review suggested, `2` invalid input or error. Review findings are not proof of malicious activity.

## What gets checked

| Signal | Reason to review |
| --- | --- |
| Install script on a new or changed package | The package declares preinstall, install or postinstall code; check whether it should run. |
| Same-version integrity change | The expected artifact digest changed without an accompanying version change. |
| Integrity removed | Previously recorded integrity metadata is missing. |
| Source origin change | The recorded protocol or host/port changed. |
| Newly observed non-default source | A dependency with a previously unknown source (including new entries) resolves outside the default HTTPS npm registry, including local tarballs and Git sources. Mirrors may legitimately trigger this. |

## Use in GitHub Actions

See [the PR workflow example](examples/pr-review.yml). Copy it to `.github/workflows/lockguard.yml` and review the full commit SHA pinned in the example before running. The example uses read-only repository permission, Git-object snapshots (`HEAD^1` vs the merge candidate), no secrets, and no dependency install or execution of PR scripts. It deliberately fails if a root lockfile is missing; new/deleted locks require manual review. Keep untrusted workflows away from privileged runners and secrets; protect workflow changes through normal repository review.

Alternatively pass two local snapshot paths to the Action via its `before` and `after` inputs. Findings are written to the job summary and cause a failed step, so the reviewer can decide whether to accept them. The example pins the first successfully tested commit.

## Limits and safety

- npm lockfile v2/v3 only, comparison by installed path. Root records and local workspace link-only records are ignored; moved packages can appear as removed/added.
- Same-version comparison is string equality. Integrity values are *not* recalculated or cryptographically checked. Source comparison detects known URL origins; missing or unparsable sources and same-origin tarball path changes are not flagged as source changes. A newly observed non-default known source is flagged separately.
- Install scripts are reported from `hasInstallScript`; the tool does not read their bodies. Changes in script content with otherwise unchanged metadata cannot be detected.
- No vulnerability database, package provenance, malware analysis, or guarantee of safety. Use established vulnerability/provenance checks alongside this tool.
- 32 MiB input limit, up to 200 finding details displayed (total count and counts by signal retained). Source URLs and integrity strings are not printed; package paths are rendered with restricted characters. Treat reports as potentially sensitive nonetheless, especially private package names.
- The [initial GitHub Actions run](https://github.com/timaaa2005/lockguard/actions/runs/52998196586) passed both the tests and a smoke test of the Action. The consumer PR workflow example is not yet hosted-tested.

## Development

```sh
node --check src/lockguard.mjs
node --test
```

Changes should include a small reproducible test and a clear statement of the supported evidence. See [the scope](SPEC.md) and [contribution guidance](CONTRIBUTING.md).

## Documentation sources

- [npm package-lock.json format](https://github.com/npm/cli/blob/latest/docs/lib/content/configuring-npm/package-lock-json.md)
- [GitHub Action metadata syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax)
- [GitHub secure use recommendations](https://docs.github.com/en/actions/reference/security/secure-use)

License: [MIT](LICENSE).
