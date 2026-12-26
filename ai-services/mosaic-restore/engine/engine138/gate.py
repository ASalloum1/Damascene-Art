"""One quality gate for both the standalone check and the full CLI."""

from pathlib import Path
import json
import cv2 as cv
from engine137.final import restore as previous
from engine136.core import load, sha, preflight
from inlay.limit import inventory
from auto_face import _lid_session
from .quality import inspect

MESSAGES = {
    "outside_limit": "تجاوز الضرر 40% من مجموع الأسطح الفعلية للصندوق.",
    "retake": "أعد تصوير الوجه المتضرر من زاوية أقرب إلى العمودية مع ضبط التركيز على الزخارف وإرسال الصورة بدقتها الأصلية.",
    "unknown": "نحتاج معلومات إضافية عن الأسطح ومساحات الضرر قبل الترميم.",
    "eligible": "يمكن بدء الترميم. يظل التحقق من النتيجة ضرورياً.",
}


def check(image, mask_file, *, physical=None, synthetic=False, check_only=True):
    if physical is not None and synthetic:
        raise ValueError("Conflicting area evidence")
    image, mask_file = Path(image).resolve(), Path(mask_file).resolve()
    cv.setNumThreads(2)
    cv.setRNGSeed(0)
    photo = load(image.parent, image.name)
    mask = load(mask_file.parent, mask_file.name, True)
    if mask.shape != photo.shape[:2] or not mask.any():
        raise ValueError("Expected a non-empty matching binary mask")
    area = (
        inventory(physical)
        if physical is not None
        else dict(
            status="unknown",
            reason="missing_surface_areas" if not synthetic else "projection_pending",
        )
    )
    q = inspect(photo, mask)
    if area["status"] == "outside_limit":
        status = "outside_limit"
    elif q["status"] == "retake":
        status = "retake"
    elif synthetic and check_only:
        token = _lid_session.set({})
        try:
            _, _, area, _ = preflight(image, mask_file, synthetic=True)
        finally:
            _lid_session.reset(token)
        status = area["status"]
    elif synthetic:
        status = "pending"
    else:
        status = area["status"]
    return dict(
        version="1.38",
        status=status,
        quality=q,
        area=area,
        message_ar=MESSAGES.get(status, ""),
    )


def restore(image, mask_file, *, physical=None, synthetic=False, keep=False):
    image, mask_file = Path(image).resolve(), Path(mask_file).resolve()
    before = sha(image), sha(mask_file)
    gate = check(
        image, mask_file, physical=physical, synthetic=synthetic, check_only=False
    )
    if gate["status"] not in ("eligible", "pending"):
        return None, gate
    if before != (sha(image), sha(mask_file)):
        raise ValueError("Inputs changed after quality check")
    path, r = previous(
        image, mask_file, physical=physical, synthetic=synthetic, keep=keep
    )
    if path is None:
        return None, dict(
            gate, status=r["status"], area=r, message_ar=MESSAGES[r["status"]]
        )
    if before != (r["image_sha256"], r["mask_sha256"]):
        raise ValueError("Inputs changed during restoration")
    r.update(version="1.38", quality=gate["quality"])
    temp = path / "report138.tmp"
    temp.write_text(json.dumps(r, indent=2, allow_nan=False))
    temp.replace(path / "report.json")
    return path.rename(path.with_name(path.name.replace("v137-", "v138-"))), r
