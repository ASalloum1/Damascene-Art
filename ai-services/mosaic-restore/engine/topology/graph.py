"""Infer order only when the intact portions show evidence for alternation."""

from . import CONFIG
import numpy as np
from .crossings import direction


def links(nodes, pitch, gray=None):
    options = []
    for i, n in enumerate(nodes):
        for j in range(i):
            b = nodes[j]
            diff = b["p"] - n["p"]
            dist = np.linalg.norm(diff)
            if not 3.25 * pitch < dist < 9.5 * pitch:
                continue
            u = diff / dist
            if gray is not None:
                # Reject collinear but disconnected fragments across a pearl gap.
                sites = np.linspace(n["p"], b["p"], max(12, round(dist)))
                normal = np.array([-u[1], u[0]])
                q = (
                    sites[:, None]
                    + normal[None, None]
                    * np.array([-0.52, -0.35, 0.35, 0.52])[None, :, None]
                    * pitch
                )
                v = gray[tuple(np.rint(q).astype(int)[:, :, ::-1].transpose(2, 0, 1))]
                if (v.min(1) < 106).mean() < 0.8:
                    continue
            for ni, axis in enumerate(n["pair"]):
                if axis not in b["pair"]:
                    continue
                bi = b["pair"].index(axis)
                dots = np.array(
                    [direction(n["angles"][ni]) @ u, direction(b["angles"][bi]) @ u]
                )
                if min(abs(dots)) < np.cos(np.deg2rad(12.0)):
                    continue
                options.append(
                    (
                        dist / pitch + (1 - np.mean(abs(dots))) * 40,
                        (i, ni, int(np.sign(dots[0]))),
                        (j, bi, -int(np.sign(dots[1]))),
                    )
                )
    taken = set()
    edges = []
    for cost, l, r in sorted(options):
        if l not in taken and r not in taken:
            taken.update([l, r])
            edges.append((l[0], l[1], r[0], r[1]))
    return edges


def candidates(gray, info, area):
    from .infer import nodes

    nn = nodes(gray, info)
    good = []
    for i, n in enumerate(nn):
        if (
            min(n["arms"]) < CONFIG["min_arm_score"]
            or n["loss"] > CONFIG["max_shape_error"]
        ):
            continue
        n["id"] = i
        x, y = np.int32(np.rint(n["p"]))
        n["edit"] = bool(area[y, x])
        good.append(n)
    return good


def infer_order(nn, edges, g, observed, pitch):
    from .infer import evidence

    for n in nn:
        evidence(n, g, pitch)
        x, y = np.int32(np.rint(n["p"]))
        n["observed"] = bool(observed[y, x] > 3.6 * pitch)
    return resolve(nn, edges)


def resolve(nn, edges):
    # Learn the alternation tendency exclusively on untouched links.
    checks = [
        int((nn[i]["local"] == u) != (nn[j]["local"] == v))
        for i, u, j, v in edges
        if all(nn[t]["observed"] and nn[t]["confidence"] > 0.12 for t in (i, j))
    ]
    rate = sum(checks) / max(1, len(checks))
    use = (
        len(checks) >= CONFIG["min_verified_links"]
        and rate >= CONFIG["min_alternating_fraction"]
    )
    for i, n in enumerate(nn):
        votes = []
        for j, u, k, v in edges:
            if i not in (j, k):
                continue
            if i == k:
                j, k, u, v = k, j, v, u
            b = nn[k]
            if b["confidence"] < 0.16:
                continue
            choice = u if b["local"] != v else 1 - u
            votes.append((b["id"], choice))
        n["neighbors"] = votes
        n["order"] = n["local"]
        n["trace"] = "local"
        if use and votes and len(set(t[1] for t in votes)) == 1:
            if votes[0][1] == n["local"]:
                n["trace"] = "confirmed"
            elif n["confidence"] < (0.24 if len(votes) > 1 else 0.13):
                n["trace"] = "alternation"
                n["order"] = votes[0][1]
            else:
                n["trace"] = "conflict"
        if n["trace"] == "local" and n["confidence"] < 0.16:
            n["trace"] = "ambiguous"
    return dict(checked=len(checks), alternating=sum(checks), enabled=use)
