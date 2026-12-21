# PushGuard source-v2 on Google Colab

1. Extract this ZIP on your computer and upload `PushGuard_Source_V2_Training.ipynb` using Colab’s Upload notebook option. Choose a CPU runtime.
2. Run the first cell and select the original ZIP when prompted. The notebook unpacks the package and installs an isolated Python 3.11 environment and Node 24. Installation needs internet access. It runs the extractor locally within the Colab VM.
3. Run the preflight and dataset review cells. The included eight files are synthetic schema fixtures with explicitly unapproved provenance. They include positive annotations and benign look-alikes. They are suitable for checking conversion and splitting.
4. Upload only authorized synthetic or sanitized source data to the Colab VM. Use the Colab Files panel to upload JSONL and set `DATASET_INPUT` to its runtime path. Keep proprietary source or live secrets out of a hosted runtime. Use the existing local pipeline for data that cannot be uploaded.
5. Review the source, complete annotations, exact file digest, discovery misses and group split. After explicit owner approval, enter the printed dataset digest and set the training flag to True. Each record must already carry independently reviewed provenance with `approved_for_training: true`. The converter preserves these fields and never grants approval.
6. Run the training and download cells. A successful run produces `source_v2_model.pkl`, `model.json`, the split manifest, held-out metrics and a saved-artifact parity report. Download the results ZIP before ending the Colab runtime. Use a new `RUN_NAME` for another run.

## Input and offsets

The canonical format is documented in `docs/SOURCE_V2_PIPELINE.md`. The converter also accepts one `pushguard-source-annotations-v1` record per line. This input uses the same source, group, template, filename, completeness, provenance and annotations fields, plus `offset_unit: "utf16"` or `"codepoint"`. Both forms measure offsets in LF-normalized source. Start is inclusive and end exclusive. UTF-16 offsets pass through exactly. Code-point offsets are translated using UTF-16 code-unit counts. Split surrogate pairs, out-of-bounds or overlapping spans and mismatched optional `expected_text` are rejected.

Annotate every positive occurrence, preserving its label and supported category. For a reviewed benign-only file, provide an empty annotations array. The existing extractor generates negative candidates from otherwise unlabeled spans only when the file is marked complete. It never assigns positive labels based on scanner rules. Give related projects and templates stable group IDs. The split logic also joins exact repeated candidate values to limit leakage.

The notebook performs structural and inference arithmetic checks before fitting. After approved training, it checks Python and JavaScript probabilities and classes on feature vectors and float32 tree-root probes, then repeats parity using the saved PKL and JSON. Reported end-to-end metrics use occurrence start positions and retain the existing rule/model union. Scores are uncalibrated. The package uses separate source-v2 paths and the original 14-feature model stays in the project.

Hosted execution details are described in the [Google Colab FAQ](https://research.google.com/colaboratory/faq.html).
