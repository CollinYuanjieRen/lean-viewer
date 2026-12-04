---
name: lean-viewer
description: Build and locally host an interactive proof atlas from a checked Lean 4 project. Use for proof dependency maps, mathematical reading guides, notation dictionaries, pinned source inspection and portable proof context.
---

# Lean Viewer

Start with a checked Lake package in Git and a small set of proof topics. The viewer uses the references in elaborated declaration types and values. A chart edge represents either a direct Lean reference or a witnessed path through omitted declarations. Mathematical analogies belong in the reading guide.

## Prepare an edition

Use [the example edition](example/edition.json) and its [dictionary](example/dictionary.json) as templates. Set the imported module, module-name prefix, and source directory relative to the Lake package. Each topic supplies a stable ID, title, note, prose and qualified declaration names. For each named topic node, specify its proof anchors in `sections`. Anchors must be reachable in Lean from the corresponding root. An optional topic application must depend on a displayed rule. Pin a source revision with `commit`, or use the clean current revision. Give a paper URL and citation when the guide explains a paper.

Describe the shared definition or specification once, then show its specializations and examples. Use the primary source's mathematical names and notation, followed by established field conventions. Use one dictionary entry per concept in scope across the cards, search, inspector and handoff. Retain the qualified Lean identifiers for lookup. Distinguish hypotheses, proved claims, and external estimates. Trace a surprising connection or an apparent island through the compiled graph before changing the diagram.

## Build and serve

From this skill directory, run:

```sh
python3 scripts/build.py EDITION.json LAKE_PACKAGE EMPTY_OUTPUT_DIRECTORY
node scripts/serve_viewer.mjs EMPTY_OUTPUT_DIRECTORY /index.html 4190
```

Open `http://127.0.0.1:4190/`. The exported site also works on a static web host. **Copy proof context** provides local file paths when served by the loopback server and shareable URLs on a static host. The ZIP contains full source modules from the selected closure. Review that output separately before publishing a user's edition.

## Inspect the result

Start at the overview and follow a topic through its proof to a pinned source line. All topics share a pannable map at each level. Pack regions by measured dimensions, keep cross-topic paths visible, and leave lines passive so a drag can start on them. Check the path in the side panel. Definitions and specifications are pale blue; theorem and lemma cards are pale green. Role names also appear as text.

Keep display magnification independent of proof granularity. Clicking a node enters details. Escape restores the parent view. Buttons, keyboard zoom, modified wheel and pinch gestures magnify the same map. Test an intermediate level at both zoom limits, pan across a topic boundary with WASD or arrow keys, and return to the parent. Check a long formula, a phone-width layout, search by Lean name, and the selected declaration's context handoff.
