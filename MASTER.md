# Astryx notebook format v1 — implementation plan

**Status** · Target design for onelabresearch/astryx. Baseline commit `a1b7d36` implements the earlier prototype. Format version 1 is independent of the npm package version.

## What the author sees

An author opens `image-models.astryx/` in a browser, edits a prompt, runs a cell and sees a gallery. Changing the gallery width updates the existing images immediately. Changing the prompt marks affected results stale. The author decides when to spend another model call.

Ship one public npm package, `astryx`. It owns the CLI, browser editor, compiler, renderer, dependency resolution, execution and storage adapters. Each notebook contains one configuration file and one cell directory. Install dependencies once at the workspace root.

```text
research/
  package.json
  bun.lock
  image-models.astryx/
    astryx.toml
    cells/
      001-intro.md
      002-generate.ts
      003-gallery.tsx
  agent-tests.astryx/
    astryx.toml
    cells/
      001-evaluate.ts
  data/
  assets/
  output/
```

The parent is the workspace. Data and shared assets live there. Store generated files under `output/<notebook>/<run-id>/`. Keep credentials in the host environment and cache, logs, installed dependencies and build products in host-managed storage outside the notebook. Share installed dependencies across the workspace. Isolate state and results by notebook and run. Allow a folder to travel without carrying secrets, source datasets or execution history. Report missing external inputs by name when reopening it elsewhere.

## File contract

- The folder stem identifies the notebook within its workspace. The TOML title is its display name. New notebooks use a nonempty slug and the suffix `.astryx`.
- Discover direct files under `cells/`. Accept a three-digit ID and optional slug, as in `002.ts` or `002-generate.ts`. Allocate from 001 and retain 000 for imports. Reject duplicate IDs across extensions. Keep IDs stable when the author renames or moves a cell.
- Sort numerically by default. On first manual reorder, write a complete `[notebook].order` array of string IDs. Update it on insert and delete. Append newly discovered IDs in numeric order. Report duplicate or missing references before saving. Never renumber files to reorder them.
- Start with Markdown, HTML, CSS, JSON, TS and existing JS support. Add TSX as the first compiled UI cell. Keep standard relative imports for helpers and ordinary package imports for reusable libraries. Resolve notebook files inside the selected root and detect symlink escapes.
- A save changes the edited file only, plus metadata when necessary. Check revisions, validate first, stage writes and recover interrupted multi-file changes. Preserve unrelated TOML keys and comments.

### Minimal astryx.toml

```toml
title = "Image Models"
version = "1"
```

### Optional settings in the same file

```toml
[display]
layout = "stacked"
width = "100%"
height = "auto"

[execution]
runtime = "bun"
reactive = false

[params]
count = 4
seed = 42

[presets.mobile]
width = 390
height = 844

[cells.003]
preset = "mobile"
height = 600
```

After dragging cells, an optional `[notebook]` table can contain `order = ["001", "003", "002"]`. Order controls presentation. Execution follows dependencies.

### Workspace package.json

```json
{
  "private": true,
  "type": "module",
  "dependencies": {}
}
```

The example is an empty workspace before installation. Install Astryx once at the root with `bun add astryx` after publication. Add provider SDKs and UI libraries there as needed. Preserve existing package scripts and use the workspace package manager’s lockfile. Resolve all notebooks against that root. Include the lockfile hash in cache keys and run records. When a notebook travels alone, identify missing packages and offer a workspace install.

During migration, collect dependencies from legacy notebook manifests and preview a single root manifest diff. Preserve compatible versions and flag conflicts before writing. Use separate workspaces for incompatible dependency sets. Keep the original manifests in the legacy backup.

## Browser and execution contract

### One editor for every workspace

The repository owns the Astro pages. The Astro homepage reuses `example.astro` so visitors can try the browser demo at both `/` and `/example/`. `apps/website/src/pages/editor.astro` imports the browser client and styles from `apps/local/src/web`. During `npm pack`, Astro builds the editor once. The package includes its HTML, hashed browser assets and the bundled Bun host.

The local host resolves static files relative to the installed package and notebook data relative to the working directory. It serves the same editor at `/` and `/editor/`. The browser calls `/api/notebooks` and loads a selection through `/api/notebook/<name>`. Creating or switching notebooks requires no Astro files, rebuild or extra server per notebook. Compiling a user-authored UI cell is a separate runtime operation.

The current host reads legacy notebooks from `<workspace>/notebooks/`. During the folder migration, change discovery and loading behind these endpoints. Verify that two sibling `.astryx/` directories open in the same installed editor without modifying the package or adding files to either notebook.

### Cell behavior

**Editor.** Build the shell in Astro with native HTML, CSS and TypeScript. Use a persistent editor and output node per cell. Preserve cursor, selection, undo history and mounted state during unrelated saves. Provide insert, duplicate, move, delete, run and stop. Keep the notebook header compact with Settings, Parameters and Run All.

**Settings.** The visual panel and TOML view edit the same model. Resolve each property from built-in defaults, notebook display settings, selected preset, cell settings and finally explicit display arguments. Later values win. Reset removes the local override. In the example, cell 003 resolves to 390 × 600. A code override of width 720 yields 720 × 600. Screenshot and preview use the same resolved dimensions.

**Execution.** Use Bun for trusted local TypeScript. Compile cells as real modules with source maps. The proposed public helpers are `params`, `cell(id)` and `display(value, options)` from `astryx`. A default export produces one automatic output. An explicit display emits an additional output. Keep provider-specific AI libraries optional.

```ts
// 002-generate.ts — use a fixture before connecting a paid provider
import { params } from "astryx"

export default Array.from({ length: params.count }, (_, index) => ({
  label: "Sample " + (index + 1),
  seed: params.seed + index
}))
```

```tsx
// 003-gallery.tsx — the host resolves cell data before browser mounting
import { cell } from "astryx"

const samples = await cell("002")
export default function Gallery() {
  return <ul>{samples.map(({ label, seed }) =>
    <li key={seed}>{label} · {seed}</li>
  )}</ul>
}
```

Track literal cell references and module imports. Reject missing dependencies and cycles with the dependency path. Run prerequisites once per run. Key results by source, dependency revisions, parameters and runtime. Tag events with notebook, cell, revision and run ID. Drop late responses. Cancel interrupted work and enforce validated time, concurrency and output limits. Default to manual execution for paid or side-effecting work.

**Rendering.** Pass typed records across the host boundary. Render text, tables, JSON, images and asset lists automatically. Send asset references instead of large inline payloads. Compile user-authored TSX at run time with the appropriate adapter. Mount trusted components into persistent DOM targets and dispose them on replacement. Use optional Shadow DOM for styles and isolated browser previews for untrusted apps or exact viewport tests. Keep credentials and server imports out of client bundles. Run untrusted code in isolated compute before enabling hosted execution.

## Delivery sequence

Complete each checkpoint in order. Record the verification command and result in the implementing PR. Check off a milestone only after its acceptance case passes.

- [ ] **1. Format and migration** — In `packages/core`, implement folder discovery, versioned TOML parsing, validation and ordering. Replace the narrow TOML parser so booleans, arrays and nested tables round-trip. Update `packages/scripts/new-notebook.ts` and the local server together when enabling folder creation. Verify create → open → reorder → save → reopen using two notebooks sharing one workspace.
- [ ] **2. Preserve existing work** — Import legacy star-block files into fresh sibling directories. Preserve the original bytes, section headings, Markdown bullets, cell bodies and legacy dotted IDs through an explicit ID mapping. Flag ambiguous headers or collisions before writing. Copy existing data and exports to distinct external destinations with collision checks. A second import must leave the first intact. Test all three examples in `packages/notebooks` before retiring the old writer.
- [ ] **3. Package and host** — Extend the packaged `astryx` command with `astryx new image-models`, `astryx open image-models.astryx` and `astryx run image-models.astryx`. Test an installed tarball in an empty workspace. Verify the notebook still contains only `astryx.toml` and `cells/` after running it. Run a second notebook using the same dependency, verify one root installation and confirm independent outputs for identical cell IDs.
- [ ] **4. Runtime** — Replace manual import splitting and source escaping in `packages/runtime-bun`. Test multiline imports, template literals, semicolon-free code, relative imports, type errors, cycles, timeout, cancellation and stale responses. Stop run and export on save failure.
- [ ] **5. Browser UI** — Reuse the Astro project in `apps/website` and host APIs in `apps/local`. Replace whole-page HTML rewrites with keyed cell updates. Add settings, parameter controls and per-cell resets. Test that a resize preserves input focus and triggers zero executions.
- [ ] **6. Outputs** — Extend `packages/renderer` and the core output types. Render actual tables, galleries and TSX. Test style isolation, viewport sizing, cleanup and HTML/PNG exports. Verify unrelated edits preserve a mounted counter.
- [ ] **7. AI and hosted execution** — Stream model and agent events into the same output protocol. Persist assets externally and expose preview, files and errors. Validate with a deterministic image fixture, then an opt-in live run. Add Vercel-hosted isolated execution after local acceptance.

## Release check

From a clean install, create a notebook, edit and reorder cells, run a dependency chain, resize one preview, export an asset and reopen it. Verify stable IDs, intact source, one execution per prerequisite, zero extra paid calls and no generated files in the notebook. Keep the legacy reader until migration passes on existing examples. Defer additional framework adapters, freeform canvas and editor extensions until this workflow passes.
