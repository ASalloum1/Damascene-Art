"""Preserve verified paths. Only attempt geometric recovery for inconclusive polygons."""
from engine260 import pipeline as prior


def needs_geometry(gate, physical, synthetic):
    return (synthetic and physical is None and gate.get("status") == "unknown"
            and gate.get("quality", {}).get("status") == "pass"
            and gate.get("area", {}).get("reason") == "cannot_confirm_single_surface"
            and "calibration_error" in gate)


def check(image, mask, physical=None, synthetic=False):
    gate = prior.check(image, mask, physical, synthetic)
    if not needs_geometry(gate, physical, synthetic):
        return gate
    from .regional import check as regional_check
    return regional_check(image, mask, gate)


def restore(image, mask, dest, physical=None, synthetic=False, keep=False):
    gate = prior.check(image, mask, physical, synthetic)
    if not needs_geometry(gate, physical, synthetic):
        return prior.restore(image, mask, dest, physical, synthetic, keep)
    from .regional import restore as regional_restore
    return regional_restore(image, mask, dest, gate, keep)
