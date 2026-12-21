"""Validate precomputed features. This does not extract features from raw code."""
import math
import numpy as np
import pandas as pd

_MAX_MODEL_INPUT = float(np.finfo(np.float32).max)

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
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError("All 14 fields must contain numbers.") from exc
    if not all(math.isfinite(value) for value in numbers):
        raise ValueError("All values must be finite.")
    # sklearn's tree estimators convert inference inputs to float32 internally.
    if any(abs(value) > _MAX_MODEL_INPUT for value in numbers):
        raise ValueError("Values must fit the model's 32-bit floating-point input format.")
    return pd.DataFrame([numbers], columns=FEATURES)
