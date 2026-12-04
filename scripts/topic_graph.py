"""Project the compiled declaration graph onto the atlas's named results."""
from collections import deque
from itertools import combinations


def anchor_paths(nodes, anchors):
    """Find a shortest reference path between every reachable pair of anchors."""
    paths, counts = {}, {}
    for source in sorted(anchors):
        parent = {source: None}
        queue = deque([source])
        while queue:
            current = queue.popleft()
            # build.py sorts dependencies by fully qualified declaration name.
            for child in nodes[current][3]:
                if child not in parent:
                    parent[child] = current
                    queue.append(child)
        counts[source] = len(parent)
        paths[source] = {}
        for target in sorted(anchors.intersection(parent) - {source}):
            via = []
            step = parent[target]
            while step != source:
                via.append(step)
                step = parent[step]
            paths[source][target] = via[::-1]
    if any(source in paths[target] for source in paths for target in paths[source]):
        raise ValueError("Mutually reachable named declarations cannot form a proof DAG")
    return paths, counts


def chart(paths, selected):
    """Transitive reduction after restricting full Lean reachability to the view."""
    visible = set(selected)
    edges = []
    for source in sorted(visible):
        below = visible.intersection(paths[source])
        covered = below.difference(*(paths[middle] for middle in below))
        edges.extend([source, target, paths[source][target]] for target in sorted(covered))
    return {"nodes": list(selected), "edges": edges}


def topic_atlas(maps, sections, paths):
    regions = {m["id"]: {d for root in m["nodes"] + m["applications"]
                         for d in sections[root]["nodes"]} for m in maps}
    global_edges = chart(paths, sorted(paths))["edges"]
    heads = {node for m in maps for node in m["nodes"]}

    # Place applications under their closest visible prerequisite(s). A proof
    # can use more than one rule. Keep the dependency direction in every edge.
    for topic in maps:
        roots = set(topic["nodes"])
        for app in topic["applications"]:
            used = roots.intersection(paths[app])
            closest = used.difference(*(paths[middle] for middle in used))
            if not closest:
                raise ValueError(f"Application {app} uses no displayed rule in {topic['id']}")
            for root in sorted(closest):
                applications = sections[root].setdefault("applications", [])
                if app not in applications:
                    applications.append(app)

    def evidence_key(edge):
        source, target, via = edge
        return len(via), -(int(source in heads) + int(target in heads)), source, target

    relations = []
    for a, b in combinations(regions, 2):
        left, right = regions[a] - regions[b], regions[b] - regions[a]
        shared = sorted(regions[a] & regions[b], key=lambda i: (i not in heads, i))
        forward = sorted((e for e in global_edges if e[0] in left and e[1] in right), key=evidence_key)
        reverse = sorted((e for e in global_edges if e[0] in right and e[1] in left), key=evidence_key)
        if shared or forward or reverse:
            relations.append({"from": a, "to": b, "shared": shared, "forward": forward, "reverse": reverse})

    return {"nodes": list(regions), "edges": relations}


def expand_components(nodes, maps, sections, named):
    """Expose up to three previously hidden direct references at each component."""
    def source_declarations(ids):
        return {i for i in ids if nodes[i][5] and nodes[i][2] in {"definition", "theorem", "inductive", "opaque"}}

    users = {root: [] for root in sections}
    for i, node in enumerate(nodes):
        for dependency in node[3]:
            if dependency in users:
                users[dependency].append(i)

    added_counts = {}
    for root, section in sections.items():
        base = list(dict.fromkeys(section["nodes"] + section.get("applications", [])))
        already_shown = set(base).union(*(m["nodes"] for m in maps if root in m["nodes"]))
        candidates = {d for i in base for d in nodes[i][3]} - already_shown
        candidates = source_declarations(candidates) or source_declarations(set(users[root]) - already_shown)
        paths, counts = anchor_paths(nodes, candidates.union(base))

        def priority(i):
            # A direct root reference that survives reduction carries the main
            # argument. Next prefer a named theorem or a documented notion.
            direct = (i in nodes[root][3] and not any(i in paths[b] for b in base[1:])) or root in nodes[i][3]
            return (not direct, i not in nodes[root][3] and root not in nodes[i][3],
                    nodes[i][0].startswith("_private."), nodes[i][2] != "theorem",
                    i not in named, nodes[i][1] != nodes[root][1], i)

        expanded = chart(paths, base)
        for i in sorted(candidates, key=priority):
            trial = chart(paths, [*expanded["nodes"], i])
            if any(i in (a, b) and not via for a, b, via in trial["edges"]):
                expanded = trial
                added_counts[i] = counts[i]
                if len(expanded["nodes"]) == len(base) + 3:
                    break
        section["expanded"] = expanded
    return added_counts
