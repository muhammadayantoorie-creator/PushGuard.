"""Convert, review and train a source-v2 dataset from the Colab package."""
import argparse
import hashlib
import json
from pathlib import Path

from .preprocess import normalized_source, prepare_dataset, utf16_slice
from .training import plan_grouped_split, train_new_source_model, verify_export_parity


def convert_records(records):
    """Preserve human labels and translate explicitly declared source offsets."""
    converted = []
    for record in records:
        if record.get("schema") != "pushguard-source-annotations-v1":
            raise ValueError("Expected the source annotation input schema.")
        unit = record.get("offset_unit")
        if unit not in {"utf16", "codepoint"}:
            raise ValueError("Declare utf16 or codepoint offsets in LF-normalized source.")
        source = normalized_source(record["source"])
        annotations = []
        for annotation in record["annotations"]:
            start, end = annotation["start"], annotation["end"]
            if type(start) is not int or type(end) is not int or not 0 <= start < end:
                raise ValueError("Expected increasing integer annotation offsets.")
            if unit == "codepoint":
                if end > len(source):
                    raise ValueError("Annotation is outside the source.")
                start, end = (len(source[:offset].encode("utf-16-le")) // 2 for offset in (start, end))
            value = utf16_slice(source, start, end)
            if "expected_text" in annotation and value != annotation["expected_text"]:
                raise ValueError("Annotation text does not match its source span.")
            annotations.append({"start": start, "end": end, "label": annotation["label"],
                                "category": annotation["category"]})
        output = {key: record[key] for key in ("id", "group_id", "template_family", "filename",
                                               "annotation_complete", "provenance")}
        if "language" in record:
            output["language"] = record["language"]
        output.update(schema="pushguard-source-dataset-v2", source=source, annotations=annotations)
        converted.append(output)
    return converted


def review(prepared):
    rows = prepared["rows"]
    report = {
        "features": prepared["contract"]["spec"]["features"],
        "extractor_sha256": prepared["contract"]["extractorSha256"],
        "files": len(prepared["records"]),
        "candidate_rows": len(rows),
        "positive_candidates": sum(row["label"] for row in rows),
        "negative_candidates": sum(row["label"] == 0 for row in rows),
        "missed_annotations": sum(item["missed"] for item in prepared["discovery"]),
        "files_with_missed_annotations": [item["record_id"] for item in prepared["discovery"] if item["missed"]],
    }
    try:
        split = plan_grouped_split(prepared)
    except ValueError as error:
        report["split_error"] = str(error)
    else:
        report["independent_components"] = len(split["components"])
        report["partition_files"] = {name: len(ids) for name, ids in split["partitions"].items()}
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--convert-to", type=Path)
    parser.add_argument("--approved-dataset-sha256")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.convert_to and (args.approved_dataset_sha256 or args.output):
        parser.error("Convert and review before requesting training.")
    if bool(args.approved_dataset_sha256) != bool(args.output):
        parser.error("Training requires the reviewed dataset digest and an output directory.")

    # Bind review and training to exactly the bytes that are parsed.
    data = args.dataset.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    if args.approved_dataset_sha256 and args.approved_dataset_sha256 != digest:
        parser.error("Dataset bytes differ from the explicitly approved digest.")
    if args.convert_to:
        records = convert_records([json.loads(line) for line in data.decode("utf-8-sig").split("\n") if line.strip()])
        prepared = prepare_dataset(records)
        converted = "".join(json.dumps(record, ensure_ascii=True, allow_nan=False) + "\n" for record in records)
        with args.convert_to.open("xb") as output:
            output.write(converted.encode("utf-8"))
        digest = hashlib.sha256(converted.encode("utf-8")).hexdigest()
    else:
        records = [json.loads(line) for line in data.decode("utf-8-sig").split("\n") if line.strip()]
        prepared = prepare_dataset(records)
    print(json.dumps({"dataset_sha256": digest, **review(prepared)}, indent=2), flush=True)
    if not args.approved_dataset_sha256:
        print("Training skipped. Review the data and approve its exact digest before fitting.")
        return
    result = train_new_source_model(prepared, args.output, approved=True)
    print(json.dumps(result["report"], indent=2))
    parity = verify_saved_exports(args.output, prepared)
    (args.output / "saved-export-parity.json").write_text(
        json.dumps(parity, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps({"saved_export_parity": parity}, indent=2))


def verify_saved_exports(output, prepared):
    """Compare the saved PKL and JSON on held-out vectors and split probes."""
    import joblib
    from .preprocess import node_bridge

    output = Path(output)
    payload = json.loads((output / "model.json").read_text(encoding="utf-8"))
    node_bridge("validate-model", model=payload)
    if payload["extractor_sha256"] != prepared["contract"]["extractorSha256"]:
        raise ValueError("The saved model uses a different extractor.")
    # Load only the local PKL produced by this training run.
    saved = joblib.load(output / "source_v2_model.pkl")
    test_ids = set(plan_grouped_split(prepared)["partitions"]["test"])
    vectors = [row["features"] for row in prepared["rows"] if row["record_id"] in test_ids]
    return verify_export_parity(saved["model"], payload, vectors, payload["features"])


if __name__ == "__main__":
    main()
