"""Validate precomputed features. This does not extract features from raw code."""
import math
import pandas as pd

FEATURES = [
    "length_log", "diversity", "entropy", "digits", "upper", "lower",
    "hex_fraction", "dashes", "spaces", "placeholder", "secret_hint",
    "benign_hint", "quoted", "assignment",
]

def feature_frame(values):
    if len(values) != len(FEATURES):
        raise ValueError("Exactly 14 numeric features are required.")
    try:
        numbers = [float(value) for value in values]
    except (TypeError, ValueError) as exc:
        raise ValueError("All 14 fields must contain numbers.") from exc
    if not all(math.isfinite(value) for value in numbers):
        raise ValueError("All values must be finite.")
    return pd.DataFrame([numbers], columns=FEATURES)
