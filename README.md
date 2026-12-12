# Astryx

Astryx is a local-first browser notebook for TypeScript, web experiments and AI workflows.

[Notebook format and implementation plan](MASTER.md) · [Contributor instructions](AGENTS.md)

## Target format

An author opens a folder such as `image-models.astryx/`. Its only entries are `astryx.toml` and `cells/`. All notebooks in a workspace share its root `package.json` and lockfile. A single npm package supplies the editor, execution and rendering. The workspace holds datasets and generated assets.

## Running the current prototype

The current Bun host reads legacy star-block notebooks. Folder format v1 is planned. From the repository root, install dependencies and copy an example into the host's discovery directory.

```sh
bun install
mkdir -p notebooks
cp -Rn packages/notebooks/button-lab notebooks/
bun run dev
```

Open [localhost:7331](http://localhost:7331). Use trusted local code. TypeScript runs in a Bun child process with time and output limits. The prototype supports Markdown, JSON, CSS and HTML previews, TypeScript checks and execution, HTML fragment export and optional PNG capture. Run `bun run screenshots:install` for Chromium.

## Shared editor

Open the Astro homepage or the packaged host’s examples. Edit any cell, press **Shift + Enter** to run it or **Ctrl / Cmd + Enter** to run the notebook in order. Use **+ Code cell** to experiment. Changes stay in this browser. The reset arrow restores one example cell.

Browser cells run TypeScript after type stripping. The last expression, `display(value)`, DOM nodes and `console.log` render below the code. Later cells can read snapshots of earlier top-level named variables that support structured cloning. Functions and DOM nodes stay in their own cell. Rerun later cells to refresh their inputs. Try adding a cell with `xs.filter(x => x > 0).length` in Math playground.

Each output uses an isolated sandboxed frame with network access restricted by its content security policy. Use trusted code. The loop guard and completion timeout cannot interrupt every form of synchronous work. For package imports, file access and type checking, use the local Bun workspace editor.

- [Dune studies](http://localhost:7331/example/?book=dunes) generates a gallery, palette, split comparison, monochrome study and downloadable contact sheet.
- [Math playground](http://localhost:7331/example/?book=math) plots sine waves, tangents and polar roses with live sliders.
- [Web components](http://localhost:7331/example/?book=web) mounts a step sequencer and a counter. Play starts audio. Switching notebooks stops playback.

In the examples, open **Config** beside **Run all**. Edit output size, code visibility and parameters in Settings or `astryx.toml`. Use the resize icon on a cell to override output dimensions and **Use defaults** to remove its override. Display changes preserve mounted outputs. The TOML view represents this browser's demo state.

In the local editor, **Config** shows the normalized legacy settings. Apply writes HTML preview width and height to the existing numeric fields in the notebook’s `[preview]` table. Other settings remain file edits.

The [Astro editor](apps/website/src/pages/editor.astro) loads notebooks through the local Bun API. Switch notebooks in the picker. The same build serves every notebook at [localhost:7331/editor/](http://localhost:7331/editor/). Notebook authors need only the installed package and Bun.

`bun run dev` builds the editor before starting the local host. Rerun it after changing browser code or styles. The standalone Astro site has no local notebook API.

To test the unpublished package, run `npm pack` at the repository root. In a separate workspace with Bun installed, run `bun add /absolute/path/to/astryx-0.1.0.tgz`, place the legacy examples under `notebooks/`, then run `bunx astryx`. The package includes the compiled editor and host. The host reads notebooks from the workspace where you launch it.

## Development

| Command | Purpose |
| --- | --- |
| `bun run new my-study` | Create a legacy notebook in `notebooks/` |
| `bun run check` | Type-check the workspace |
| `node packages/scripts/test-examples.mjs` | Test the running local host in Playwright Chromium |
| `bun run dev:website` | Start the interactive Astro example |
| `bun run build:website` | Build the website |

The browser client and server live in `apps/local`. The Astro pages live in `apps/website`. The internal packages provide parsing, rendering and Bun execution. Follow the [delivery sequence](MASTER.md#delivery-sequence) when migrating these pieces.
