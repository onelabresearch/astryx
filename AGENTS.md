# Working on Astryx

Read [README.md](README.md) for the supported contract and [MASTER.md](MASTER.md) for implementation priorities.

- Keep one package, one editor and one execution planner. Hosts mount the public API. Avoid host-specific copies or per-notebook app scaffolds.
- Preserve version 1 folders, stable IDs, browser portability and a shared workspace manifest. Keep data, secrets, dependencies and run outputs outside notebook folders.
- Keep legacy parsing confined to migration and tests. Never mutate original legacy files or overwrite existing import destinations.
- Keep the local server on loopback. Imported code starts idle. Treat Bun execution as trusted local work only. Display-only settings must preserve mounted output state.
- Keep application changes in the package. Add tests at the narrowest useful layer, then exercise the installed tarball with the commands in README.md. Report untested paths.
- Update both documents when the contract changes. Keep publishing, deployment and hosted execution separate from source changes.
