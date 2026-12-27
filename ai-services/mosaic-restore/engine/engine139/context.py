from contextvars import ContextVar
from hashlib import sha256
from pathlib import Path
from copy import deepcopy
import cv2 as cv

forced_plane = ContextVar("qualified_single_plane", default=None)


def initial(image, mask_file):
    row = forced_plane.get()
    if row is None:
        return {}
    photo = cv.imread(str(image))
    mask = cv.imread(str(mask_file), 0) > 0
    photo[mask] = 127
    return {
        (mask.shape, sha256(mask.tobytes() + photo.tobytes()).digest()): deepcopy(row)
    }
