"""Compare normalized, masked tool receipts on one reviewed line-level corpus."""
import argparse
import json
import math
import re
from pathlib import Path


def occurrences(items):
    result = set()
    for item in items:
        if (set(item) != {"file_id", "line"} or not isinstance(item["file_id"], str)
                or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", item["file_id"])
                or type(item["line"]) is not int or item["line"] < 1):
            raise ValueError("Use anonymized file IDs and one-based lines only.")
        result.add((item["file_id"], item["line"]))
    return result


def compare(gold, receipts):
    if gold.get("reviewed") is not True or not re.fullmatch("[a-f0-9]{64}", gold.get("corpus_sha256", "")):
        raise ValueError("Provide the reviewed shared corpus digest.")
    expected = occurrences(gold["findings"])
    results = []
    seen = set()
    for receipt in receipts:
        tool = receipt["tool"]
        if tool not in {"PushGuard", "Gitleaks", "TruffleHog", "detect-secrets"} or tool in seen:
            raise ValueError("Provide one receipt per known comparison tool.")
        seen.add(tool)
        if receipt.get("corpus_sha256") != gold["corpus_sha256"] or receipt.get("completed") is not True:
            raise ValueError("The receipt must cover the same corpus and a completed scan.")
        if receipt.get("verification_disabled") is not True or not receipt.get("version") or not receipt.get("configuration"):
            raise ValueError("Record a pinned tool version and offline configuration.")
        duration = receipt["elapsed_ms"]
        if type(duration) not in {int, float} or not math.isfinite(duration) or duration <= 0:
            raise ValueError("Provide an actual positive elapsed time.")
        actual = occurrences(receipt["findings"])
        tp, fp, fn = len(actual & expected), len(actual - expected), len(expected - actual)
        results.append({"tool": tool, "version": receipt["version"], "configuration": receipt["configuration"],
                        "elapsed_ms": duration, "tp": tp, "fp": fp, "fn": fn,
                        "precision": tp / (tp + fp) if tp + fp else None,
                        "recall": tp / (tp + fn) if tp + fn else None,
                        "f1": 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else None})
    return {"corpus_sha256": gold["corpus_sha256"],
            "unit": "Unique anonymized file ID and one-based finding line. Multiple findings on one line collapse.",
            "results": results}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gold", type=Path)
    parser.add_argument("receipts", nargs="+", type=Path)
    args = parser.parse_args()
    gold = json.loads(args.gold.read_text(encoding="utf-8"))
    receipts = [json.loads(file.read_text(encoding="utf-8")) for file in args.receipts]
    print(json.dumps(compare(gold, receipts), indent=2, allow_nan=False))
