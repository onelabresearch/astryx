# Astryx

Editable TypeScript notebooks for the browser and trusted local workspaces. One package supplies the editor, execution planner, ZIP format and CLI. The static Astro site and local CLI serve the same editor. Any client application can mount it in an element.

**Development preview.** This branch builds a private npm tarball. No registry install, account or hosted execution service is required. See [MASTER.md](MASTER.md) for the architecture, decisions and remaining work.

## Try it from this checkout

Use Bun, Node and npm. Run these commands at the repository root.

```sh
bun install --frozen-lockfile
bun run dev:website
```

Open [the example gallery](http://localhost:4321/). Edit TypeScript, press Shift + Enter for the focused cell or Ctrl / Cmd + Enter for all. The site keeps example edits in browser storage when available. Use Download to keep a portable copy. Open notebook ZIP loads a copy in memory. Review the source and run it explicitly.

## Install in a separate workspace

```sh
# From the repository root
repo="$PWD"
npm pack
mkdir -p ../my-lab && cd ../my-lab
# In a fresh workspace only
printf '%s\n' '{"private":true,"type":"module"}' > package.json
bun add "$repo/astryx-0.1.0.tgz"
./node_modules/.bin/astryx new study
./node_modules/.bin/astryx new plots browser
./node_modules/.bin/astryx run study 002
./node_modules/.bin/astryx open study
```

Open [the workspace](http://127.0.0.1:7331) or the URL printed by the CLI. Set `PORT` to change it. One server discovers every sibling `*.astryx/` folder. Use Save to write local edits. Run and type check save pending changes first. Stale writes are rejected. Download your edits before reloading a conflict.

**Trust boundary.** Bun executes with your local file, environment and network permissions. Inspect a notebook and its dependencies before running it. Never expose the local server to other users. Browser cells run in restricted frames with no package loader. Use data that can be shared publicly in web examples.

## Notebook contract

```text
my-lab/
  package.json
  bun.lock
  study.astryx/
    astryx.toml
    cells/
      001-values.ts
      002-sum.ts
  plots.astryx/
    astryx.toml
    cells/
      001-values.ts
      002-sum.ts
  data/study/
  output/study/<run-id>/
```

Only the TOML and numbered cells travel in a notebook ZIP. Put secrets, dependencies, inputs, generated assets and shared helpers outside it. Share the workspace and lockfile as well when code needs local dependencies. Check source for secrets before sharing.

```toml
title = "Study"
version = "1"

[execution]
runtime = "bun"

[params]
scale = 1

[display]
width = "100%"
height = "auto"
code = true

[cells.002]
height = 240
```

Only the title and format version are required. Omitted runtime means browser. The CLI creates Bun notebooks by default. Use three-digit IDs, optional slugs and one of `.ts`, `.js`, `.md`, `.html`, `.css`, `.json`. Change order with `[notebook]` and `order = ["002", "001"]`. Other IDs follow in numeric order. IDs remain stable.

```ts
// 001-values.ts
export default [2, 3, 5, 7]
```

```ts
// 002-sum.ts
const values = cell<number[]>("001")
export default values.reduce((sum, n) => sum + n, 0) * params.scale
```

Use literal IDs and JSON-compatible exports for portable code. `display(value)` emits an additional output. The last displayed data value is the fallback result. A run executes the selected cell and all explicit prerequisites once each, even when a previous run succeeded. **Rerunning a dependent cell can repeat paid work.** Save expensive results to files and load them from a separate cell.

Browser cells can draw with DOM and Canvas, use the final expression as output, and reuse cloneable named values from earlier cells in the current session. Only explicit `cell("001")` references schedule prerequisites. Local Bun cells are independent modules with real imports, top-level await, `ctx.data.json("input.json")`, `ctx.out.writeJson("result.json", value)` and `ctx.table(rows)`. The optional `astryx/cell` import provides typed Bun helpers for `cell`, `params` and `display`.

## Embed in a page

Run this on the client after the element exists. Use the same API from Astro, a Svelte action or vanilla TypeScript.

```ts
import { mount, createNotebook, pack, unpack } from "astryx"

const notebook = createNotebook("sums", "browser")
const view = mount(document.querySelector<HTMLElement>("#notebook")!, {
  notebook,
  mode: "interactive",
  storageKey: "lesson-1-v1"
})
await view.run("002") // trusted starter only
const bytes = pack(view.snapshot())
const restored = unpack(bytes)
// On navigation or component teardown
view.destroy()
```

The source is `{ id, toml, files }` with filenames relative to `cells/`. Omit `storageKey` for an in-memory session. Give independent drafts distinct keys. `onChange(source)` lets the host persist changes. `viewer` shows read-only source and static previews. `interactive` embeds an editable notebook. `editor` adds workspace navigation. Automatic execution defaults off. Reserve `localRevision` for the local CLI bridge. See [public types](packages/editor/src/index.d.ts).

## Move a notebook

```sh
./node_modules/.bin/astryx export study
./node_modules/.bin/astryx import study.astryx.zip study-copy
./node_modules/.bin/astryx migrate notebooks/old-lab migrated-lab
```

Migration reads the previous `notebook.astryx` and TOML, preserves original files, records ID mappings and sections, and copies legacy data and outputs to external folders. Review dependencies in the old package manifest and add compatible ones at the workspace root. Check custom paths, dotted references and helper imports manually. Import and migration refuse existing destinations.

## Verify

```sh
bun run check
bun run test
bun run build
bunx playwright install chromium
bun run test:package
```

The last test builds a tarball, installs it in a temporary workspace, runs the CLI and tests local edits, conflicts, multiple embeds, ZIP import and the three examples in Chromium. Set `ASTRYX_CHROMIUM` for an existing Chromium executable. The separate local HTML-to-PNG utility uses Playwright's own browser installation.
