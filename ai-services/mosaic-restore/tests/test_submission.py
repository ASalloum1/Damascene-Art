"""What the service accepts as a photo, a mask and corners, and the code it refuses the rest with."""
import io
import tempfile

import pytest
from PIL import Image

from tests.conftest import mask, picture


def refused(answer, code, detail):
    assert answer.status_code == 422, answer.text
    assert answer.json() == {"code": code, "detail": detail}


@pytest.mark.parametrize("fmt", ["PNG", "JPEG"])
def test_a_photo_with_its_mask_is_accepted_at_once(service, fmt):
    service.scenario(sleep=30)
    answer = service.submit(photo=picture(fmt=fmt))
    assert answer.status_code == 202
    body = answer.json()
    assert body.keys() == {"id", "status"} and body["status"] == "running"
    assert service.client.get(f"/restorations/{body['id']}").json() == body


def animated():
    buffer = io.BytesIO()
    frames = [Image.new("RGB", (64, 48), color) for color in ("red", "blue")]
    frames[0].save(buffer, format="PNG", save_all=True, append_images=frames[1:])
    return buffer.getvalue()


def turned():
    exif = Image.Exif()
    exif[0x0112] = 6
    return picture(fmt="JPEG", exif=exif)


@pytest.mark.parametrize("photo, detail", [
    (b"", "invalid_image"),
    (b"<html>not a photo</html>", "invalid_image"),
    (picture(fmt="WEBP"), "invalid_image"),
    (picture(fmt="JPEG", size=(640, 480))[:-2000], "invalid_image"),
    (animated(), "invalid_image"),
    (picture(mode="RGBA", color=(1, 2, 3, 0)), "transparent"),
    # The engine would turn it and the mask would not follow.
    (turned(), "not_upright"),
])
def test_a_file_that_is_no_usable_photo(service, photo, detail):
    refused(service.submit(photo=photo), "image_unsuitable", detail)


@pytest.mark.parametrize("limits", [{"MOSAIC_MAX_IMAGE_SIDE": 63}, {"MOSAIC_MAX_IMAGE_PIXELS": 64 * 48 - 1},
                                    {"MOSAIC_MAX_IMAGE_BYTES": 100}])
def test_a_photo_above_a_limit(start, limits):
    with start(**limits) as service:
        refused(service.submit(), "image_unsuitable", "too_large")


def test_an_upload_far_above_the_limit_is_refused_before_it_is_read(start):
    with start(MOSAIC_MAX_IMAGE_BYTES=1000) as service:
        answer = service.client.post("/restorations", content=b"x" * 3_000_000, headers={"Content-Type": "multipart/form-data"})
        refused(answer, "image_unsuitable", "too_large")


@pytest.mark.parametrize("damage, detail", [
    (b"", "invalid_mask"),
    (b"not a picture", "invalid_mask"),
    (picture(fmt="JPEG"), "invalid_mask"),
    (mask(size=(64, 47)), "mask_size"),
    (mask(size=(48, 64)), "mask_size"),
    (mask(damaged=None), "empty_mask"),
])
def test_a_mask_that_does_not_fit_the_photo_is_a_fault_of_the_caller(service, damage, detail):
    refused(service.submit(damage=damage), "error", detail)


def test_damage_starts_at_mid_grey(service):
    def grey(level):
        image = Image.new("L", (64, 48), 0)
        image.paste(level, (0, 0, 8, 8))
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        return buffer.getvalue()

    refused(service.submit(damage=grey(127)), "error", "empty_mask")
    assert service.submit(damage=grey(128)).status_code == 202


def test_damage_over_40_percent_of_the_whole_picture_is_too_large_for_any_lid_in_it(service):
    refused(service.submit(photo=picture((100, 100)), damage=mask((100, 100), (0, 0, 100, 41))), "damage_too_large", "picture")
    assert service.submit(photo=picture((100, 100)), damage=mask((100, 100), (0, 0, 100, 40))).status_code == 202


FOUR = [[5, 5], [60, 4], [61, 44], [4, 45]]
EIGHT = [[20, 2], [44, 2], [60, 14], [60, 34], [44, 46], [20, 46], [4, 34], [4, 14]]


@pytest.mark.parametrize("corners", [None, FOUR, FOUR[::-1], FOUR[2:] + FOUR[:2], EIGHT, [[0, 0], [64, 0], [64, 48], [0, 48]],
                                     [[5.5, 5.25], [60, 4], [61, 44], [4, 45]]])
def test_four_or_eight_corners_reach_the_worker_as_they_were_given(service, corners):
    service.started(corners=corners)
    assert service.seen()["corners"] == corners


@pytest.mark.parametrize("corners", [
    "not json", "{}", "null", "4", [], FOUR[:3], FOUR + [[1, 1]], EIGHT[:7], [[5, 5], [60, 4], [61, 44], [4]],
    [[5, 5], [60, 4], [61, 44], [4, 49]], [[-1, 5], [60, 4], [61, 44], [4, 45]], [["5", 5], [60, 4], [61, 44], [4, 45]],
    [[True, 5], [60, 4], [61, 44], [4, 45]], "[[NaN,5],[60,4],[61,44],[4,45]]", "[[Infinity,5],[60,4],[61,44],[4,45]]",
    "[" * 100_000,
])
def test_corners_that_are_not_four_or_eight_points_of_the_photo(service, corners):
    refused(service.submit(corners=corners), "error", "invalid_corners")


@pytest.mark.parametrize("files", [{}, {"image": ("photo", picture())}, {"mask": ("mask.png", mask())}])
def test_a_request_without_its_files_still_answers_with_a_code(service, files):
    refused(service.client.post("/restorations", files=files or None), "error", "invalid_request")


def test_a_refused_request_leaves_nothing_behind_and_the_engine_free(service):
    refused(service.submit(damage=b"x"), "error", "invalid_mask")
    assert service.job_folders() == []
    assert service.client.get("/health").json()["busy"] is False


def test_the_worker_gets_exactly_the_bytes_of_the_photo_and_the_mask(service):
    photo, damage = picture(fmt="JPEG"), mask()
    service.scenario(sleep=30)
    service.started(photo=photo, damage=damage)
    job = service.work_dir / service.seen()["job"].rsplit("/", 1)[1]
    assert (job / "photo").read_bytes() == photo
    assert (job / "mask.png").read_bytes() == damage


def test_an_upload_is_never_spooled_to_the_system_temporary_folder(start, monkeypatch):
    noise = io.BytesIO()
    Image.effect_noise((1500, 1500), 90).save(noise, format="PNG")
    assert len(noise.getvalue()) > 2_000_000
    monkeypatch.setattr(tempfile, "tempdir", "/nonexistent")
    with start() as service:
        assert service.submit(photo=noise.getvalue(), damage=mask((1500, 1500))).status_code == 202
    assert tempfile.tempdir == "/nonexistent"
