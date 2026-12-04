"""Build a static proof atlas from a Lake package and a curated edition."""
import argparse
import html
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

from context_pack import write_context
from notation import concordance
from topic_graph import anchor_paths, chart, expand_components, topic_atlas

here = Path(__file__).resolve().parent
assets_dir = here.parent / "assets"


def build(edition_path, repo, site):
    config = json.loads(edition_path.read_text())
    maps = config.pop("maps")
    sections = config.pop("sections")
    lexicon = json.loads((edition_path.parent / config["dictionary"]).read_text())
    terms = lexicon["declarations"]
    if not maps or any(not m["nodes"] for m in maps):
        raise ValueError("Each topic needs at least one declaration")
    if len(set(m["id"] for m in maps)) != len(maps):
        raise ValueError("Topic IDs must be unique")
    if site.exists() and any(site.iterdir()):
        raise ValueError("Choose a new or empty output directory")
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=repo)
    revision = git("rev-parse", "--verify", config.get("commit", "HEAD") + "^{commit}").decode().strip()
    prefix = git("rev-parse", "--show-prefix").decode().strip()
    config["commit"] = revision
    config["toolchain"] = (repo / "lean-toolchain").read_text().strip()
    subprocess.run(["git", "diff", "--quiet", revision, "--", config["sourceBase"], "lean-toolchain",
                    "lakefile.toml", "lakefile.lean", "lake-manifest.json"], cwd=repo, check=True)
    subprocess.run(["lake", "build", "+" + config["module"]], cwd=repo, check=True)
    assets = ["atlas.css", "atlas.mjs", "overview.mjs", "source.html", "source.mjs", "handoff.mjs"]
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp)
        raw = subprocess.check_output(["lake", "env", "lean", "-j1", "--run", here / "Export.lean",
                                      config["module"], config["modulePrefix"], *sections], cwd=repo)
        rows = {n: (m, k, ds, outside, line)
                for n, m, k, ds, outside, line in map(json.loads, raw.splitlines())}
        names = sorted(rows)
        ids = {n: i for i, n in enumerate(names)}
        modules = sorted({row[0] for row in rows.values()})
        mid = {m: i for i, m in enumerate(modules)}
        (out / "source").mkdir()
        for mod, i in mid.items():
            source = Path(config["sourceBase"]) / (mod.replace(".", "/") + ".lean")
            (out / "source" / f"{i}.txt").write_bytes(git("show", f"{revision}:{prefix}{source}"))
        nodes = [[n, mid[m], kind, sorted(ids[d] for d in ds), outside, line]
                 for n in names for m, kind, ds, outside, line in [rows[n]]]
        def entry(n):
            return {"name": n, **terms[n]}

        all_anchors = {ids[n] for n in set(sections).union(*sections.values())}
        paths, counts = anchor_paths(nodes, all_anchors)
        components_by_id = {}
        for name, details in sections.items():
            root, children = ids[name], [ids[n] for n in details]
            if not set(children).issubset(paths[root]):
                raise ValueError(f"Unreachable component detail in {name}")
            components_by_id[root] = chart(paths, [root, *children])
        views = [{**item, **chart(paths, [ids[n] for n in item["nodes"]]),
                  "applications": [ids[n] for n in item.get("applications", [])]} for item in maps]
        overview = topic_atlas(views, components_by_id, paths)
        counts.update(expand_components(nodes, views, components_by_id, {ids[n] for n in terms}))
        # Reduce the union at each scale so prerequisites remain visible across topic boundaries.
        topic_nodes = sorted({i for topic in views for i in topic["nodes"]})
        detail_nodes = sorted({i for s in components_by_id.values() for i in s["expanded"]["nodes"]})
        sheets = [chart(paths, topic_nodes), chart(anchor_paths(nodes, set(detail_nodes))[0], detail_nodes)]
        components = [{**entry(n), "details": [entry(d) for d in ds]} for n, ds in sections.items()]
        meta = {i: {"count": count} for i, count in counts.items()}
        result = {"nodes": nodes, "modules": modules, "maps": views, "overview": overview, "sections": components_by_id, "sheets": sheets,
                  "meta": meta, "edition": {**config, "dictionary": "dictionary.json"}}
        glossary, dictionary = concordance(lexicon, meta, ids, maps[0]["nodes"][0], out)
        (out / "graph.json").write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
        esc = html.escape
        chapters = ''.join(f'<section class="chapter"><h2><a href="?map={m["id"]}#overview">{esc(m["title"])}</a></h2><p>{esc(m["prose"])}</p>' +
                           ''.join(f'<p><a href="?map={m["id"]}#component/{n}">{esc(terms[n]["title"])}</a> · {esc(terms[n]["prose"])}</p>'
                                   for n in m["nodes"] + m.get("applications", [])) + '</section>' for m in maps)
        page = (assets_dir / "atlas.html").read_text()
        for key, text in {"TITLE": esc(config["title"]), "SUBTITLE": esc(config["subtitle"]), "CHAPTERS": chapters,
                          "NOTATION": glossary, "DICTIONARY": dictionary}.items():
            page = page.replace("{{" + key + "}}", text)
        (out / "index.html").write_text(page)
        for name in assets:
            shutil.copyfile(assets_dir / name, out / name)
        for name in ("LICENSE", "NOTICE"):
            shutil.copyfile(here.parent / name, out / (name + ".txt"))
            assets.append(name + ".txt")
        write_context(out, {**config, "components": components, "lexicon": lexicon}, result, assets)

        shutil.copytree(out, site, dirs_exist_ok=True)
        print(f"{len(views)} topics, {len(nodes)} declarations, {len(modules)} source modules.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("edition", type=Path)
    parser.add_argument("package", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.edition.resolve(), args.package.resolve(), args.output.resolve())
