"""Preserve existing gates. Split only a verified pair of physical surfaces."""
from engine270 import pipeline as prior


def dual(gate):
    return (gate.get('mode') == 'geometric_planes'
            and gate.get('surfaces') == ['lid', 'front']
            and gate.get('synthetic') is True)


def check(image, mask, physical=None, synthetic=False):
    gate = prior.check(image, mask, physical, synthetic)
    if dual(gate):
        return dict(gate, version='2.8-rc', mode='independent_surfaces')
    return gate


def restore(image, mask, dest, physical=None, synthetic=False, keep=False):
    gate = check(image, mask, physical, synthetic)
    if gate["status"] != "eligible":
        return gate
    if gate.get('mode') != 'independent_surfaces':
        return prior.restore(image, mask, dest, physical, synthetic, keep)
    from .independent import run
    return run(image, mask, dest, gate, keep)
