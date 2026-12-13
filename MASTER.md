# Astryx implementation plan

The unit of distribution is one versioned npm package. The unit of authorship is a folder. The unit of execution is a request to run a cell or the whole notebook. A notebook needs no application scaffold, route file or server of its own.

## Current code

```mermaid
flowchart TD
    Site["Static Astro site"] --> Editor["astryx.mount(element, options)"]
    Host["Any client page, including SvelteKit"] --> Editor
    CLI["astryx open · one loopback server"] -->|serves built Astro editor| Editor
    Folder["Workspace folders"] <-->|revision-checked files| CLI
    Editor -->|browser notebook| Web["Planner in the tab"]
    Editor -->|local Bun notebook| CLI
    CLI --> Local["Planner in Bun"]
    Web --> Frame["Sandboxed frame per running code cell"]
    Local --> Child["Fresh Bun child per code cell"]
    Frame -->|DOM output and data| Editor
    Child -->|structured results via local API| Editor
    Child --> Files["External data and run artifacts"]
```

Both planners use [the same source](packages/core/src/engine.ts). A run uses one of them. The editor mounts into a normal DOM element with a shadow root per instance. A frame is used inside a browser cell for its live output and script context. It can resize without rebuilding the page. Static HTML gets a separate script-disabled preview. Markdown and local structured data render directly.

| Responsibility | Source of truth |
| --- | --- |
| Notebook schema and source ZIP | [config.ts](packages/core/src/config.ts), [archive.ts](packages/core/src/archive.ts) |
| Dependency analysis, order, cancellation and request-local values | [engine.ts](packages/core/src/engine.ts) |
| Editor, lifecycle and settings | [study.ts](packages/editor/src/study.ts), [config.ts](packages/editor/src/config.ts) |
| Browser compilation and output | [kernel.ts](packages/runtime-browser/src/kernel.ts), [runner.js](packages/runtime-browser/src/runner.js) |
| Local files, revision checks and migration | [workspace.ts](packages/runtime-bun/src/workspace.ts) |
| Local scheduling and real module imports | [index.ts](packages/runtime-bun/src/index.ts), [child.ts](packages/runtime-bun/src/child.ts) |
| CLI, static assets and loopback API | [local host](apps/local/src/server/index.ts) |
| Public package and deployment | [build.ts](packages/scripts/build.ts), [Astro host](apps/website/src/pages/editor.astro) |

### Execution

1. Parse version, IDs, order, parameters and runtime. Resolve the target's explicit dependencies. Reject missing IDs, cycles, invalid syntax and malformed JSON in the selected plan before calling the executor.
2. Execute serially in dependency order. A diamond graph runs its shared prerequisite once. A failure stops the remaining steps. A new request gets fresh values. The bounded source cache holds up to 64 small parsed programs per process. It never skips side effects.
3. In the browser, strip TypeScript, instrument common loops and send code and cloneable values over a private message port. An output stays mounted until replaced or destroyed. Browser session variables are a convenience. Use explicit literals such as `cell("001")` and serializable default exports for reproducibility.
4. For local execution, save edits against the current revision. The server checks the revision and admits one active operation per notebook. Each child checks the planned source and imports the actual file with Bun automatic install disabled. Relative imports and workspace packages resolve normally. A new process trades startup time for clean module state and independent termination. The CLI returns a JSON array of code-cell reports.
5. The default deadline is eight seconds. Bun captures up to 1 MiB each for stdout and stderr and bounds the result file at 5 MiB. Configure `timeoutMs`, `stdoutBytes`, `stderrBytes` and `resultBytes` under `[execution]`. Browser timeouts and loop counters are best effort. Neither runtime provides hard resource isolation for hostile workloads.
6. Output dimensions inherit from display defaults and then cell overrides. Applying a size keeps the live output. Browser parameter changes rerun the notebook. Local Bun runs require an explicit action. Avoid putting paid work in prerequisites. Keep model generation separate from loading and visualizing saved artifacts.

## Distribution and storage

| Surface | Current behavior | Next decision |
| --- | --- | --- |
| One Lab | Existing site stays independent | Link to the hosted editor. Embed selected lessons with the package only if needed. |
| Hosted Astryx | Static Astro output at `apps/website/dist`. Examples save source drafts to localStorage. ZIP imports start idle in memory. | Deploy from repository root with `bun run build`. Use one stable editor URL plus a document ID. |
| Local workspace | One installation and one `astryx open` for all notebooks. `astryx run study 002` works headlessly for agents. | Publish a reviewed npm version, pin it in the workspace and update with the package manager. |
| Other applications | Mount on the client and call `destroy()` on teardown. | Pin a package version and rebuild to upgrade. A link to the hosted editor picks up its deployment automatically. |
| Standalone download | Private npm tarball currently works with Bun. | Consider a signed CLI with embedded assets and checksums after demand is clear. A curl installer should verify releases and support rollback. |

Build the editor once before Astro builds. Static routes import the same public entry as external consumers. Changes to library code require a new build. Existing notebook files remain untouched across compatible package upgrades. Version the document schema independently. Test old ZIPs and legacy fixtures before publishing. Keep the previous package and deployment available for rollback.

## Next work in order

### 1. Harden execution before expanding the UI

- Measure planning, Bun startup, module import, execution, serialization and paint separately. Benchmark cold and warm runs for one cell, a ten-cell chain, a diamond and two simultaneous notebooks. Publish p50 and p95 with hardware, Bun version and fixture sizes. Avoid claiming a speedup from parser-cache timings alone.
- Keep fresh Bun children until measurements justify a reusable worker. Require equivalent cancellation, environment isolation, dependency refresh, memory bounds and no state leakage between runs before switching. Add process-tree cleanup, output streaming and source-mapped diagnostics.
- Add opt-in, explicit reuse for expensive results. Include source, transitive input digests, parameters, runtime and lockfile version in the key. Require an explicit version for external data and provider calls. Never put secrets in run metadata. Distinguish Run fresh from reuse and test invalidation and duplicate billing.
- Test browser worker execution for pure computation. Keep DOM output in a restricted frame. Add size limits, validate received messages, bound diagnostics and disable automatic execution for imported code. Require a separate execution origin and hard resource limits before supporting untrusted public notebooks.
- Finish interrupted-save recovery, dependency conflict previews for migration and browser draft migration. Settings preserve comments in ordinary tables and ask before reformatting complex commented TOML. Legacy source stays available. Browser drafts from the previous demo use different storage keys.

### 2. Finish notebook interactions and portability

- Add move, duplicate, delete and undo for existing cells, stable order updates, unsaved edit recovery, keyboard navigation and accessible resizing. Test two editors on one page at narrow widths. Add code-level display options and presets after defining a single dimension resolver.
- Provide a dependency report for ZIP imports and relative helper references. Keep the default ZIP source-only. Offer a separate reproducible workspace export with user-selected dependencies, a lockfile and an explicit asset list.
- Add a typed output protocol for images, files and interactive web components. Keep arbitrary provider SDKs in workspace dependencies. A Bun cell should eventually be able to return an artifact reference that a browser renderer displays. Current notebooks select one runtime. TSX, mixed-runtime graphs and stored output playback are future work.

### 3. Share and save online

Start with browser-only demos and downloadable ZIPs. No account or compute backend is needed for this stage. Add IndexedDB for larger anonymous drafts, quota errors and recovery. Keep an explicit export action because device storage can be cleared.

For cross-device saves, add authentication and an API with owner and collaborator checks. Store notebooks, immutable revision IDs, head pointers, memberships and revocable share grants in a relational database. Store source ZIPs and optional artifacts as separate private objects. Upload with size limits and a digest, then advance the head only if the base revision matches. Return a conflict on concurrent edits and offer a fork. Add quotas, retention, deletion, orphan cleanup and restore tests.

Publish a link to an immutable revision. Default to read-only source and safe output snapshots. Let recipients fork before editing. Require explicit permission to run imported code. Keep provider credentials, private inputs, environment files and unsanitized outputs out of links. Test private access denial, revocation, concurrent writes, deletion and exporting a hosted revision back to the local CLI.

### 4. Add hosted compute only when needed

Keep storage and execution independent. For remote SDKs or model credentials, the authenticated API should submit a specific immutable revision to a queue. Run it in a fresh isolated environment with resource limits, scoped file access, restricted network access and short-lived credentials. Stream events by run ID and persist authorized artifacts separately. Enforce spend limits, idempotency, cancellation and cleanup. Never run uploaded source inside the web app or its storage API.

### 5. Polish examples and release

Use the same three source notebooks for local and hosted regression tests. Expand examples and the One Lab UI after the execution contract settles. Run the [verification commands](README.md#verify), inspect the tarball contents, test a clean upgrade and rollback, confirm the npm package name and release ownership, and publish only with explicit approval.
