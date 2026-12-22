"""Review emotion analysis experiment for spec #134 (decision #94).

Ekman's six emotions in the order used by every label vector, file and report.
A vector with all six at 0 means neutral.
"""

EMOTIONS: tuple[str, ...] = ("joy", "sadness", "anger", "fear", "disgust", "surprise")
