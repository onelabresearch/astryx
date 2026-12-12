# Working on Astryx

Read [MASTER.md](MASTER.md) before changing the notebook format, runtime, editor or CLI. It contains the implementation sequence and acceptance checks. Use [README.md](README.md) for the current prototype.

- Keep the public interface behind one npm package. New notebooks contain only `astryx.toml` and `cells/`. All notebooks in a workspace share its root `package.json` and lockfile.
- Maintain one editor at `apps/website/src/pages/editor.astro`. Build it when packaging Astryx. Test the installed package from a separate workspace so missing assets or dependencies surface.
- Keep data, assets, secrets, outputs, caches and dependency installations outside notebook directories.
- Keep existing notebooks readable. Migrate into a fresh destination and verify the result before retiring legacy code.
- Preserve stable cell IDs and apply display settings without rerunning computations.
- Run the relevant milestone checks and report what passed and what remains unverified. Keep the plan and README accurate as milestones land.
