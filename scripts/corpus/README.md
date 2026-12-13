# Test corpus

Real SimHub dashboards used as integration fixtures. `npm run corpus` downloads them into the git-ignored `corpus/` folder at the repository root.

## Licensing

The corpus files belong to their authors; none of the source repositories states a licence. They are downloaded for local testing only and are **never committed or redistributed** by this project: `corpus/` is git-ignored, and committed fixtures are authored by us.

## Sources

Each source is pinned to a commit in `fetch-corpus.ts`, and only the listed paths are downloaded (sparse, blobless Git fetch). Everything lands in `corpus/<source>/<dashboard>`, where a dashboard is a folder or a `.simhubdash` file.

| Source | Dashboards |
|---|---|
| [y-lohse/simhub-dash](https://github.com/y-lohse/simhub-dash) | `Revision Endurance` (unpacked folder, incl. widgets, sidecars, `_SHFonts`, `_Backups`, `.DS_Store`) and `Revision Endurance.simhubdash` |
| [Blumlaut/simhub-dashes](https://github.com/Blumlaut/simhub-dashes) | `IC-7`, `UC-10`, `Porsche 992 GT3 Cup`, `Idle Screen.simhubdash` |
| [andreasdahl1987/DahlDesignDash](https://github.com/andreasdahl1987/DahlDesignDash) | `DahlDesignDDU` (repository folder `DahlDesignDDUDev`, renamed as its release workflow does; Visual Studio `.vs/` left out) |

Files are kept exactly as committed, including the oddities real dashboards have (e.g. `UC-10`'s main file is `Haltech UC-10.djson`).

## Behaviour

- Idempotent: a source is downloaded again only if its pinned commit or path list changed, or one of its dashboards is missing.
- `corpus/local/` is never touched. Put dashboards there by hand (e.g. SimHub stock dashboards copied from `DashTemplates/` on Windows); they are picked up by the corpus tests like the downloaded ones.
- The script only ever deletes what it created: the `corpus/.download/` scratch folder, and source folders marked with a `.corpus-source.json` stamp that are no longer listed. Anything else in `corpus/` (including `Local/` or other misspellings of `local/`) is left in place with a warning. A source folder name is reserved: if `corpus/<source>/` exists without a stamp, the script stops with an error instead of overwriting it.

## In tests

`corpus.ts` lists the dashboards and wraps corpus tests:

```ts
describeEachCorpusDashboard('readPackage', (dashboard) => {
  it('finds the main dashboard', () => { /* dashboard.path, dashboard.kind */ });
});
```

When the corpus is absent, this reports a single skipped test instead of failing. CI runs `npm run corpus` before the tests, so corpus tests always run there.
