# Local validation — 2026-12-31

Node.js v24.24.0, local cloud environment. No npm dependencies installed, no scripts from inspected packages executed.

- `node --test`: 11 passing tests, covering clean changes, all five signal types, paths/workspaces, invalid input, safe output, exit statuses, finding-type counts under report truncation, newly observed sources, and local simulation of the Action's job summary.
- `node --check src/lockguard.mjs`: passed.
- Synthetic examples: 1 added, 0 removed, 2 changed, 3 review findings; exit 1.
- Local YAML parsing passed for action metadata, test workflow and consumer example. GitHub-hosted CI has not yet been run.
- Real public data: `actions/checkout` lockfile comparisons, fetched as data through the GitHub API, with Git blob hashes verified exactly. [v7.0.0](https://github.com/actions/checkout/blob/v7.0.0/package-lock.json), blob `a67144b0e6b45e7d74b82b480ecac5f9abacd3ce`, versus [v7.0.1 commit](https://github.com/actions/checkout/blob/3d3c42e5aac5ba805825da76410c181273ba90b1/package-lock.json), blob `faf0e22120b3e68dd2d480968fe3ae5227079ad4`: 60 added, 30 removed, 116 changed, zero supported review signals; exit 0. Comparing v7.0.1 against itself gave zero changes and exit 0. No claim that this proves either dependency tree secure. Those third-party lockfiles are not included in this repository.

At the time of this local validation: no external adopters, hosted CI runs or Marketplace publication yet.
