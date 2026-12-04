# Lean Viewer

An installable Codex skill for exploring a Lean 4 proof in a browser. Follow a mathematical result to the declarations that prove it, inspect the type and proof references behind each connection, and open the source at the checked revision.

## Try the example

With Git, Python 3, Node.js and Lean via elan installed, run these commands from the repository root:

```sh
python3 scripts/build.py example/edition.json example site
node scripts/serve_viewer.mjs site /index.html 4190
```

Open [the local viewer](http://127.0.0.1:4190/). Select **Addition laws**, then **Adding zero before doubling** to see how the proof uses additivity and the zero law. Use **+ / −** to magnify the map and **Escape** to go up a proof level. Compiling the bundled example uses its pinned toolchain.

## Install as a skill

Clone this repository as `lean-viewer` inside your Codex skills directory (by default `~/.codex/skills/`). Invoke `$lean-viewer` from a chat with access to the Lean project. The [skill instructions](SKILL.md) describe the edition format and the build command for another Lake package.

The generated directory is a static website. The included local server adds a same-machine folder handoff. Mathematical formulas render as native MathML; the build uses the bundled Temml distribution under its [upstream license](scripts/vendor/Temml-LICENSE.txt).

## License and attribution

Lean Viewer is distributed under the [Apache License, Version 2.0](LICENSE).
Original author: **CollinYuanjieRen**. When redistributing the viewer or a
derivative, include the license, retain the applicable attributions from
[NOTICE](NOTICE), and identify modified files as described in section 4.
The generated site's reading guide and downloadable viewer bundle include the
attribution. If you use the viewer in a paper or presentation, a link back to
Lean Viewer is appreciated.
