"""Write the plain-text entry point and portable archive for one atlas edition."""
import zipfile


def write_context(out, edition, graph, assets):
    indices = {node[0]: i for i, node in enumerate(graph["nodes"])}
    modules = graph["modules"]
    source_files = [f"source/{i}.txt" for i in range(len(modules))]
    manifest = ["# Source index", "", "Each link opens the complete pinned Lean module.", ""]
    manifest.extend(f"- [{name}]({filename})" for name, filename in zip(modules, source_files))
    (out / "sources.md").write_text("\n".join(manifest) + "\n")

    lines = [
        "# " + edition["title"], "", edition["subtitle"], "",
        *([f"Paper: [{edition['citation']}]({edition['paper']})", ""] if edition.get("paper") else []),
        f"Lean edition: `{edition['commit']}`, `{edition['toolchain']}`.", "",
        "Topics: " + ", ".join(m["title"] for m in graph["maps"]) + ".", "",
        f"The graph contains {len(indices):,} declarations in {len(modules):,} "
        f"source module(s) under `{edition['modulePrefix']}`. Dependencies outside this scope "
        "are counted at the boundary. The source links below open files without JavaScript.", "",
        "[All source modules](sources.md) · [Dependency graph](graph.json) · "
        "[Interactive map](index.html)", "",
        "In graph.json, each nodes row contains the qualified name, zero-based module index, "
        "declaration kind, direct dependency indices into nodes, count of external references, "
        "and one-based source line when uniquely resolved. Source files follow the order in modules. "
        "An edge in a declaration sheet or section is [result, prerequisite, intermediate nodes].", "",
    ]
    for group in edition["components"]:
        lines.extend(["## " + group["title"], "", group["prose"], ""])
        for item in [group, *group["details"]]:
            name, module, _, _, _, line = graph["nodes"][indices[item["name"]]]
            src = source_files[module]
            where = f", line {line}" if line else ""
            lines.append(f"- {item['title']} — `{name}`, [source]({src}){where}.")
            if item is not group:
                lines.append("  " + item["prose"])
        lines.append("")
    if edition.get("lexicon"):
        lines[2:2] = ["[Notation and terminology](notation.md) · [Lean declaration dictionary](dictionary.json)", ""]
    (out / "CONTEXT.md").write_text("\n".join(lines))
    files = ["CONTEXT.md", "sources.md", "graph.json", "index.html", *assets, *source_files]
    if edition.get("lexicon"):
        files.extend(["notation.md","dictionary.json"])
    archive = out / "proof-context.zip"
    temporary = archive.with_suffix(".tmp")
    with zipfile.ZipFile(temporary, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for filename in files:
            bundle.write(out / filename, filename)
    temporary.replace(archive)
