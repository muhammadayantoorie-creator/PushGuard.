"""Measure the deployed JSON model on a reviewed, independent source corpus."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from sklearn.calibration import calibration_curve
from sklearn.metrics import (accuracy_score, average_precision_score, brier_score_loss,
                             confusion_matrix, f1_score, precision_recall_curve, precision_score,
                             recall_score, roc_auc_score, roc_curve)

from .preprocess import ROOT, load_dataset, node_bridge, normalized_source, prepare_dataset
from .training import source_metrics


def record_digest(record):
    return hashlib.sha256(json.dumps(record, sort_keys=True, ensure_ascii=True).encode("utf-8")).hexdigest()


def no_leakage(reference, holdout):
    for key in ("id", "group_id", "template_family"):
        if {r[key] for r in reference["records"]} & {r[key] for r in holdout["records"]}:
            raise ValueError("Training and evaluation share record, project or template IDs.")
    train_text = {normalized_source(r["source"]) for r in reference["records"]}
    if train_text & {normalized_source(r["source"]) for r in holdout["records"]}:
        raise ValueError("Training and evaluation share source text.")
    if {r["value_sha256"] for r in reference["rows"]} & {r["value_sha256"] for r in holdout["rows"]}:
        raise ValueError("Training and evaluation share exact candidate values.")


def scores(model, vectors):
    predictions = []
    for start in range(0, len(vectors), 512):
        predictions.extend(node_bridge("predict-vectors", model=model, vectors=vectors[start:start + 512]))
    return np.array([p["class"] for p in predictions]), np.array([p["probabilities"][1] for p in predictions])


def classification_metrics(expected, labels, probabilities):
    tn, fp, fn, tp = (int(value) for value in confusion_matrix(expected, labels, labels=[0, 1]).ravel())
    precision, recall, pr_thresholds = precision_recall_curve(expected, probabilities)
    fpr, tpr, roc_thresholds = roc_curve(expected, probabilities)
    observed, predicted = calibration_curve(expected, probabilities, n_bins=10, strategy="uniform")
    return {
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        "accuracy": accuracy_score(expected, labels),
        "precision": precision_score(expected, labels, zero_division=0),
        "recall": recall_score(expected, labels, zero_division=0),
        "f1": f1_score(expected, labels, zero_division=0),
        "false_positive_rate": fp / (fp + tn), "false_negative_rate": fn / (fn + tp),
        "mean_squared_probability_error": brier_score_loss(expected, probabilities),
        "calibration": {"mean_predicted": predicted.tolist(), "observed_positive_fraction": observed.tolist()},
        "pr": {"precision": precision.tolist(), "recall": recall.tolist(), "thresholds": pr_thresholds.tolist(),
               "average_precision": average_precision_score(expected, probabilities)},
        "roc": {"fpr": fpr.tolist(), "tpr": tpr.tolist(),
                "thresholds": [float(t) if np.isfinite(t) else None for t in roc_thresholds],
                "auc": roc_auc_score(expected, probabilities)},
    }


def evaluate(records, training, manifest):
    if any(r.get("provenance", {}).get("approved_for_evaluation") is not True
           or r["provenance"].get("kind") not in {"synthetic", "authorized_sanitized"}
           or not r["provenance"].get("rights") for r in records):
        raise PermissionError("Evaluation requires reviewed provenance and rights per source record.")
    reference = {r["id"]: record_digest(r) for r in training}
    recorded = manifest["reproducibility"]["records"]
    if len(training) != len(recorded) or reference != {r["id"]: r["sha256"] for r in recorded}:
        raise ValueError("Reference dataset does not match the complete training-run manifest.")
    holdout = prepare_dataset(records)
    no_leakage(prepare_dataset(training), holdout)
    model = json.loads((ROOT / "model/source-v2.json").read_text(encoding="utf-8"))
    node_bridge("validate-model", model=model)
    if model["extractor_sha256"] != manifest["reproducibility"]["extractor_sha256"]:
        raise ValueError("Training manifest and deployed extractor do not match.")
    rows = holdout["rows"]
    expected = np.array([r["label"] for r in rows])
    if set(expected) != {0, 1}:
        raise ValueError("Both candidate classes are required.")
    vectors = [r["features"] for r in rows]
    labels, probabilities = scores(model, vectors)
    metrics = classification_metrics(expected, labels, probabilities)
    rng = np.random.default_rng(42)
    importance = {}
    for index, feature in enumerate(model["features"]):
        shuffled = [vector.copy() for vector in vectors]
        for row, value in zip(shuffled, rng.permutation([vector[index] for vector in vectors]), strict=True):
            row[index] = float(value)
        changed_labels, _ = scores(model, shuffled)
        importance[feature] = metrics["f1"] - f1_score(expected, changed_labels, zero_division=0)
    languages = {}
    ids = [r["id"] for r in records]
    for language in sorted({r.get("language", "Code") for r in records}):
        part = [r["id"] for r in records if r.get("language", "Code") == language]
        languages[language] = source_metrics(holdout, part, model)
    categories = {}
    annotations = {(record["id"], item["start"], item["end"]): item["category"]
                   for record in records for item in record["annotations"]}
    for category in sorted(set(annotations.values())):
        indices = [i for i, row in enumerate(rows)
                   if annotations.get((row["record_id"], row["start"], row["end"])) == category]
        count = sum(value == category for value in annotations.values())
        categories[category] = {"annotated": count, "exact_candidates": len(indices),
                                "candidates_classified_positive": int(sum(labels[i] for i in indices))}
    union = source_metrics(holdout, ids, model)
    if union["truncated"] or any(result["truncated"] for result in languages.values()):
        raise ValueError("A source scan hit output limits. Report and investigate truncation before evaluation.")
    return {"scope": "Reviewed source holdout. Candidate and full-source metrics have distinct denominators.",
            "synthetic_records": sum(r["provenance"]["kind"] == "synthetic" for r in records),
            "candidate_metrics": metrics, "permutation_f1_drop_one_repeat": importance,
            "source_union": union, "source_union_by_language": languages,
            "candidate_discovery_and_recall_by_credential_category": categories}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("holdout", type=Path)
    parser.add_argument("--training-data", type=Path, required=True)
    parser.add_argument("--training-manifest", type=Path, required=True)
    args = parser.parse_args()
    result = evaluate(load_dataset(args.holdout), load_dataset(args.training_data),
                      json.loads(args.training_manifest.read_text(encoding="utf-8")))
    print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
