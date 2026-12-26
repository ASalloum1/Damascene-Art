"""Fit a finite order projective rotation with shared fixed point and horizon."""

import cv2 as cv, numpy as np
from scipy.optimize import least_squares


def matrix(z, c, theta):
    x, y, a, b, h, k = z
    T = np.array([[1, 0, c[0] + x], [0, 1, c[1] + y], [0, 0, 1.0]])
    P = np.array([[1 + a, b, 0], [b, 1 - a, 0], [h / 400, k / 400, 1.0]])
    u = np.deg2rad(theta)
    co, si = np.cos(u), np.sin(u)
    B = T @ P
    return B @ np.array([[co, -si, 0], [si, co, 0], [0, 0, 1.0]]) @ np.linalg.inv(B)


def fit_cycle(x, y, c, theta):
    x = x.astype(float)
    y = y.astype(float)

    def fun(z):
        A = matrix(z, c, theta)
        p = x @ A[:2, :2].T + A[:2, 2]
        d = x @ A[2, :2] + A[2, 2]
        return (p / np.maximum(d[:, None], 0.15) - y).ravel()

    lim = np.array([13, 13, 0.22, 0.22, 0.33, 0.33])
    z = np.zeros(6)
    for scale in [26, 12, 6, 3]:
        z = least_squares(
            fun, z, bounds=(-lim, lim), loss="cauchy", f_scale=scale, max_nfev=70
        ).x
    return matrix(z, c, theta), z
