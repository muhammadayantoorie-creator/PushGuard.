"""PushGuard: inference demo for precomputed numeric candidate features."""
import json
from pathlib import Path
import joblib
import sklearn
import gradio as gr
from features import FEATURES, feature_frame

ROOT = Path(__file__).resolve().parent
# Load only the project's own trusted artifact, not user-uploaded pickle files.
if sklearn.__version__ != "1.6.1":
    raise RuntimeError("Install the pinned requirements: scikit-learn==1.6.1")
bundle = joblib.load(ROOT / "pushguard_model.pkl")
if bundle["features"] != FEATURES or bundle["sklearn_version"] != sklearn.__version__:
    raise RuntimeError("Model feature schema or library version does not match.")
model = bundle["model"]
if (list(model.classes_) != [0, 1]
        or model.n_features_in_ != len(FEATURES)
        or list(model.feature_names_in_) != FEATURES):
    raise RuntimeError("Unexpected model schema.")

def predict(*values):
    try:
        frame = feature_frame(values)
    except ValueError as exc:
        raise gr.Error(str(exc)) from exc
    result = int(model.predict(frame)[0])
    probs = model.predict_proba(frame)[0]
    return {
        "prediction": "Potential credential" if result == 1 else "Likely benign",
        "class": result,
        "model_probability_credential": round(float(probs[1]), 4),
        "model_probability_benign": round(float(probs[0]), 4),
    }

examples = json.loads((ROOT / "examples.json").read_text(encoding="utf-8"))
demo = gr.Interface(
    fn=predict,
    inputs=[gr.Number(label=name, value=None) for name in FEATURES],
    outputs=gr.JSON(label="Prediction"),
    examples=examples,
    title="PushGuard | Credential Candidate Classifier",
    description=(
        "Choose an included synthetic numeric example or enter 14 precomputed features. "
        "This prototype classifies candidates; it does not scan source code or verify credentials. "
        "Do not enter real secrets. Model probabilities are not calibrated guarantees."
    ),
    flagging_mode="never",
)

if __name__ == "__main__":
    demo.launch()
