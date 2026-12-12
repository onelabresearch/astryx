# Astryx

Astryx is a local-first browser notebook for TypeScript, web experiments and AI workflows.

[Notebook format and implementation plan](MASTER.md) · [Contributor instructions](AGENTS.md)

## Target format

An author opens a folder such as `image-models.astryx/`. Its only entries are `astryx.toml` and `cells/`. All notebooks in a workspace share its root `package.json` and lockfile. A single npm package supplies the editor, execution and rendering. The workspace holds datasets and generated assets.

## Running the current prototype

The current Bun host reads legacy star-block notebooks. Folder format v1 and the public CLI are planned. From the repository root, install dependencies and copy an example into the host's discovery directory.

```sh
bun install
mkdir -p notebooks
cp -Rn packages/notebooks/button-lab notebooks/
bun run dev
```

Open [localhost:7331](http://localhost:7331). Use trusted local code. TypeScript runs in a Bun child process with time and output limits. The prototype supports Markdown, JSON, CSS and HTML previews, TypeScript checks and execution, HTML fragment export and optional PNG capture. Run `bun run screenshots:install` for Chromium.

## Development

| Command | Purpose |
| --- | --- |
| `bun run check` | Type-check the workspace |
| `bun run dev:website` | Start the Astro landing page |
| `bun run build:website` | Build the website |

The browser and server live in `apps/local`. The Astro site lives in `apps/website`. The internal packages provide parsing, rendering and Bun execution. Follow the [delivery sequence](MASTER.md#delivery-sequence) when migrating these pieces.
