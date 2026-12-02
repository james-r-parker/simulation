# Blob Evolution

![A world of blobs in the void: blue defenders, green food patches, rock rings and the wall between the two basins](docs/images/overview.webp)

[Live simulation](https://matrix.dotnethelp.co.uk/) | [Trailer](https://youtu.be/6oUIqGgeW4A) | [Run it](#run-it) | [How it is built](#how-it-is-built) | [Design docs](docs/designs/README.md) | [AGENTS.md](AGENTS.md) (for contributors and coding agents)

Blob Evolution is an artificial-life simulation that runs in your browser. Small creatures ("blobs") sense the world
through rays, scent and calls, eat, flee, fight, mate and die. Each one is steered by a small recurrent neural network.
Nobody trains the networks by hand: genomes are inherited, mixed and mutated, and the lives that go well leave more
descendants. You watch behaviour appear.

The world is two basins split by a wall with gaps, with food patches, rock rings, cold north and south edges and a
cycle of seasons. Blobs come in five types: forager, predator, reproducer, scout and defender. Herds of large animals
graze, spread seeds and leave carcasses.

## What to watch for

The goal is a world that is interesting to watch: with no charts open you can point at one life and narrate it. The
full list of traits and scenes is in [docs/principles.md](docs/principles.md). These are the scenes the world is
built toward; some are still rare, and the hunting ones are what the current
[Build queue](docs/designs/README.md) works on. A few to look for:

- **A real chase.** A predator closes on a heading, the prey breaks line or runs for cover, and sometimes the hunter
  gives up.
- **Refuge.** Under threat, prey stack into a rock ring, then leak back out to feed.
- **Leave a dying patch.** A forager quits an empty patch and crosses to another instead of orbiting the old one.
- **Pack or loner.** Two hunters arrive on one prey together, or one deliberately does not share.
- **Cross or stay.** Some lineages use the wall gaps. Others never do, and a drought can kill them for it.
- **Boom and bust.** A population swells, strips a patch, crashes and is recolonised.

## Screenshots

Each image is the same world (seed 7, tick 20000) at 1920 x 1080.

| View | What it shows |
| ---- | ------------- |
| ![Charts drawer](docs/images/charts.webp) | **Charts drawer** (`C`): population by type, the family river (the share of each genetic cluster over time), births and deaths by cause, catch against escape, and archive coverage. |
| ![Inspector drawer](docs/images/inspector.webp) | **Inspector** (`I`) on one defender: its life events as chips, its ray view, and the live value of every body, sense, scent, call, memory and refuge input to its brain. |
| ![Insights drawer](docs/images/insights.webp) | **Insights drawer** (`D`): the world's numbers, births and deaths per season, and tabs for scenes, families, records, export and the reel. |

The overview at the top is the main view with the drawers closed: the top bar (year, season, generation, counts per
type, how many were born in the world rather than placed, calls per 1000 ticks) over the arena. Remake all four with
`npm run screenshots` (`--seed`, `--tick`, `--cdp=<url>` for a GPU Chrome; see
[docs/designs/v6-tidy-up-and-docs.md](docs/designs/v6-tidy-up-and-docs.md)).

## Run it

You need Node 24.

```bash
npm ci
npm run dev        # Vite, http://localhost:5173
```

Add `?seed=<n>&speed=<x>` to the address to pick a world. The keys that matter most (press `?` in the app for all of
them):

| Key | Does |
| --- | ---- |
| `Space` | Pause or resume. `.` steps one tick, `Shift+.` ten, while paused |
| `[` and `]` | Slower and faster |
| `F` | Follow a blob, and carry on to its descendants after it dies |
| `C`, `I`, `D` | Charts, inspector and insights drawers (`Shift+D` shows them all as a board) |
| `1` to `4` | Lenses: temperature, scent trails, family territories, vision and calls |
| `N` | New world with a new seed (press twice) |
| `T` | TV mode: a calm camera that cuts between moments |
| `P` and `Shift+P` | Screenshot, and a 15 s clip |
| `H` | Hide the HUD |

Everything below runs headless in Node, with no browser:

```bash
npm run replay -- --seed 7 --ticks 20000                        # run one world and log its events
npm run eval -- --seeds 16 --ticks 200000 --policy map-elites-v6   # a policy on fixed seeds
npm run eval:compare -- <before.json> <after.json>              # compare two eval reports
npm run train -- --generations 50 --out .sim/train/try          # train genomes in whole worlds
npm run bench                                                   # sim step timings
```

Every command with its flags is in [docs/commands.md](docs/commands.md). The sim is deterministic: the same seed and
config give the same world, tick for tick, which is what makes replays and evals reproducible.

## How it is built

```mermaid
flowchart LR
    subgraph core["Headless core (no DOM, deterministic)"]
        sim["js/sim<br/>world, senses, brains, physics"]
        evo["js/evo<br/>archive, fitness, policies"]
        wasm["wasm/<br/>Rust kernels"]
        evo --> sim
        sim --> wasm
    end
    worker["js/worker<br/>sim worker, message protocol"]
    app["js/app<br/>frame loop, renderer, UI, pack worker"]
    cf["functions/<br/>Cloudflare Pages, D1"]
    worker --> sim
    worker --> evo
    worker -- "snapshots (shared ring)" --> app
    app -- "commands" --> worker
    app -. "share links, library" .-> cf
```

- **Sim core (`js/sim/`).** The world and its rules: ray senses, the recurrent brain, physics, food patches, seasons,
  temperature, birth and death. It never touches the DOM, the clock or `Math.random`; all randomness goes through one
  seeded generator and time is counted in ticks, so a run replays exactly. See
  [headless-sim-core.md](docs/designs/headless-sim-core.md) and [senses-and-motor.md](docs/designs/senses-and-motor.md).
- **Evolution (`js/evo/`).** The archive of genomes, the fitness that scores a death, and the policies that pick
  parents for the next blobs. The live policy is a MAP-Elites archive that keeps different ways of living, not one
  best score. See [fitness-and-selection.md](docs/designs/fitness-and-selection.md),
  [evolution-evals.md](docs/designs/evolution-evals.md) and [training.md](docs/designs/training.md).
- **Worker (`js/worker/`).** The sim and the live policy run in a Web Worker behind a validated message protocol, and
  hand snapshots to the main thread through a shared ring. See [worker-and-renderer.md](docs/designs/worker-and-renderer.md).
- **Renderer and app (`js/app/`).** The frame loop, the interface and the drawers, and a crisp vector look drawn with
  three.js (WebGPU, with a WebGL2 fallback). A pack worker blends and rigs the agents off the main thread. See
  [crisp-renderer.md](docs/designs/crisp-renderer.md) and [pack-worker.md](docs/designs/pack-worker.md).
- **WASM kernels (`wasm/`).** The hot loops (the brain, the ray march, the hash, the pheromone field, physics) are Rust,
  compiled to a committed `blob-kernels.wasm`. `npm ci` needs no Rust toolchain. See
  [wasm-kernels.md](docs/designs/wasm-kernels.md).
- **Cloudflare functions (`functions/`, `migrations/`, `js/library/`).** Share links, the gene library and the
  cross-origin isolation headers the worker needs, on Cloudflare Pages with D1. See
  [deployment-and-community.md](docs/designs/deployment-and-community.md) and [DEPLOY.md](DEPLOY.md).

## Before and after

The app was rebuilt, and the first rebuilt-versus-old comparison is the frame time in a real browser. Each number is the
95th percentile of the time between frames over a 60 s run (lower is better).

| | Frame p95 | Agents | Where it came from |
| --- | --- | --- | --- |
| The old single-thread app | 7.9 ms | 10 | [bench/legacy-baseline.json](bench/legacy-baseline.json), Chrome 154, NVIDIA Lovelace GPU, 2026-10-11 |
| The current app | 4.19 ms | 1000 | [bench/pack-worker/t14-after.json](bench/pack-worker/t14-after.json), Chrome 157, RTX 4090, 3840 x 2160, 240 Hz display, 2026-11-18 |

Read it with care. The 4.19 ms is the refresh interval of the 240 Hz display (4.17 ms): the app holds every frame at
the display's pace with 100 times the agents, and no faster than the display. The old app's viewport and display rate
were not recorded. The current app's main-thread draw cost at 1000 agents is 1.41 ms (p95) and it has no long tasks.

The sim step is measured separately and without a browser: `bench/baseline.json` has 2.56 ms per tick at 500 agents on
the dev machine (`npm run bench`), checked by a gate so it cannot slip unnoticed.

Evolution has a reference too: [evals/baselines/](evals/baselines/) holds the eval reports (16 seeds of 200000 ticks)
that later changes are compared against with `npm run eval:compare`. A change that claims to improve evolution carries
that comparison; "it looks better" is not a result.

## Contributing

Work is planned one design doc at a time. Read [AGENTS.md](AGENTS.md) first: it is written for coding agents but is the
shortest map of the repo, the commands and the rules. The plans, their status and the build order are in
[docs/designs/README.md](docs/designs/README.md).

```bash
scripts/check.sh --fix --quick   # the local gate
```

## License

MIT. Fork it, modify it, evolve it.
