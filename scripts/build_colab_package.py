"""Build the standalone Colab notebook and allowlisted download archive."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
NOTEBOOK = "PushGuard_Source_V2_Training.ipynb"
ARCHIVE = "PushGuard_Source_V2_Colab.zip"
FILES = [
    "colab/README.md", "colab/requirements.txt",
    "contracts/source-v2.json", "src/source-v2.js", "src/source-v2-hybrid.js",
    "src/scanner.js", "scripts/lib/source-v2-contract.mjs", "scripts/source_v2_bridge.mjs",
    "source_v2/__init__.py", "source_v2/preprocess.py", "source_v2/training.py",
    "source_v2/colab_run.py", "docs/SOURCE_V2_PIPELINE.md", "tests/source-v2.test.mjs",
    "data/examples/source-v2.jsonl",
]


def notebook():
    base = json.loads((ROOT / NOTEBOOK).read_text(encoding="utf-8"))
    base["metadata"]["colab"] = {"provenance": []}
    cells = []

    def add(kind, contents):
        cell = {"cell_type": kind, "id": f"colab-v2-{len(cells)}", "metadata": {},
                "source": contents.strip().splitlines(keepends=True)}
        if kind == "code":
            cell.update(execution_count=None, outputs=[])
        cells.append(cell)

    add("markdown", """
# PushGuard source-v2 training on Colab

Use a CPU runtime. Upload the package ZIP in the setup cell, then run preflight and dataset review. The same 16-feature JavaScript extractor runs here and in the Static Space. Training starts disabled and requires an explicitly approved dataset digest plus approved record provenance. The original 14-feature forest stays in the project.
""")
    add("code", """
from pathlib import Path
import hashlib
import importlib.util
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from zipfile import ZipFile

ON_COLAB = importlib.util.find_spec("google.colab") is not None if importlib.util.find_spec("google") else False
if ON_COLAB:
    from google.colab import files
    ROOT = Path(tempfile.mkdtemp(prefix="pushguard-source-v2-"))
    uploaded = files.upload()
    if set(uploaded) != {"PushGuard_Source_V2_Colab.zip"}:
        raise ValueError("Select only the original PushGuard_Source_V2_Colab.zip.")
    import io
    with ZipFile(io.BytesIO(uploaded["PushGuard_Source_V2_Colab.zip"])) as archive:
        for item in archive.infolist():
            target = (ROOT / item.filename).resolve()
            if not target.is_relative_to(ROOT):
                raise ValueError("Invalid package path.")
        archive.extractall(ROOT)
    del uploaded

    subprocess.run([sys.executable, "-m", "pip", "install", "uv"], check=True)
    environment = ROOT / ".colab-env"
    uv = [sys.executable, "-m", "uv"]
    subprocess.run([*uv, "venv", "--python", "3.11", str(environment)], check=True)
    PYTHON = environment / "bin/python"
    subprocess.run([*uv, "pip", "sync", "--python", str(PYTHON),
                    str(ROOT / "colab/requirements.txt")], check=True)
    subprocess.run([*uv, "pip", "check", "--python", str(PYTHON)], check=True)

    node_version = "24.15.0"
    architecture = {"x86_64": "x64", "aarch64": "arm64"}[platform.machine()]
    release = f"node-v{node_version}-linux-{architecture}"
    node_dir = ROOT / ".node"
    node_dir.mkdir()
    upstream = f"https://nodejs.org/dist/v{node_version}/"
    tar_name = f"{release}.tar.xz"
    with urllib.request.urlopen(upstream + "SHASUMS256.txt", timeout=60) as response:
        checksums = dict((name, digest) for digest, name in
                         (line.split() for line in response.read().decode("ascii").splitlines()))
    node_archive = node_dir / tar_name
    urllib.request.urlretrieve(upstream + tar_name, node_archive)
    if hashlib.sha256(node_archive.read_bytes()).hexdigest() != checksums[tar_name]:
        raise ValueError("Node archive checksum mismatch.")
    with tarfile.open(node_archive) as archive:
        with archive.extractfile(f"{release}/bin/node") as binary, (node_dir / "node").open("wb") as out:
            shutil.copyfileobj(binary, out)
    (node_dir / "node").chmod(0o755)
    node_archive.unlink()
    os.environ["PATH"] = str(node_dir) + os.pathsep + os.environ["PATH"]
else:
    ROOT = Path.cwd()
    PYTHON = Path(sys.executable)

def run(*args):
    subprocess.run([str(arg) for arg in args], cwd=ROOT, check=True)

run(PYTHON, "-c", "import sys, sklearn; assert sys.version_info[:2] == (3, 11); assert sklearn.__version__ == '1.6.1'")
run("node", "-e", "if (process.versions.node.split('.')[0] !== '24') process.exit(1)")
""")
    add("markdown", """
## Preflight and dataset review

Preflight checks the extractor and JS inference with hand-authored trees. The schema examples preserve their existing annotations and include benign candidates. They are unapproved and are not a performance benchmark. To use your own authorized dataset, upload JSONL in the Files panel and set its path. Use only data approved for upload to a hosted runtime.
""")
    add("code", """
run("node", "--test", "tests/source-v2.test.mjs")

DATASET_INPUT = ROOT / "data/examples/source-annotations.jsonl"
CONVERT_ANNOTATION_INPUT = True
if CONVERT_ANNOTATION_INPUT:
    # A fresh file keeps review outputs from earlier runs intact.
    review_dir = Path(tempfile.mkdtemp(prefix="dataset-review-", dir=ROOT))
    DATASET = review_dir / "dataset.jsonl"
    run(PYTHON, "-m", "source_v2.colab_run", DATASET_INPUT, "--convert-to", DATASET)
else:
    DATASET = Path(DATASET_INPUT)
    run(PYTHON, "-m", "source_v2.colab_run", DATASET)
""")
    add("markdown", """
## Approve the reviewed dataset and train

Check the annotations, data rights, discovery misses and split before authorizing a run. Copy the exact SHA-256 printed by the review cell only after you approve that dataset. Change RUN_NAME for each run. Training evaluates candidate classification and end-to-end detection on held-out groups, checks Python and JavaScript probability and class parity, exports PKL and JSON, then checks the saved files again.
""")
    add("code", """
APPROVE_NEW_MODEL_TRAINING = False
APPROVED_DATASET_SHA256 = ""
RUN_NAME = "colab-run-01"
if not RUN_NAME or Path(RUN_NAME).name != RUN_NAME or RUN_NAME in {".", ".."}:
    raise ValueError("Use one directory name for RUN_NAME.")
OUTPUT = ROOT / "artifacts" / "source-v2" / RUN_NAME
TRAINING_COMPLETE = False

if APPROVE_NEW_MODEL_TRAINING is True:
    if not APPROVED_DATASET_SHA256:
        raise ValueError("Enter the explicitly approved dataset SHA-256.")
    run(PYTHON, "-m", "source_v2.colab_run", DATASET,
        "--approved-dataset-sha256", APPROVED_DATASET_SHA256, "--output", OUTPUT)
    TRAINING_COMPLETE = True
else:
    print("Training skipped. Dataset review and explicit approval are required.")
""")
    add("code", """
if TRAINING_COMPLETE:
    result_files = ("source_v2_model.pkl", "model.json", "split-manifest.json",
                    "evaluation.json", "saved-export-parity.json")
    results_zip = OUTPUT / "PushGuard_Source_V2_Model.zip"
    with ZipFile(results_zip, "w") as archive:
        for name in result_files:
            archive.write(OUTPUT / name, arcname=name)
    print(results_zip)
    if ON_COLAB:
        files.download(str(results_zip))
else:
    print("The results download becomes available after training and parity checks pass.")
""")
    base["cells"] = cells
    return json.dumps(base, indent=1) + "\n"


def build():
    entries = {name: (ROOT / name).read_bytes() for name in FILES}
    entries[NOTEBOOK] = notebook().encode("utf-8")
    entries["package.json"] = b'{"private":true,"type":"module"}\n'
    rows = [json.loads(line) for line in entries["data/examples/source-v2.jsonl"].splitlines()]
    for row in rows:
        row["schema"] = "pushguard-source-annotations-v1"
        row["offset_unit"] = "utf16"
    entries["data/examples/source-annotations.jsonl"] = "".join(
        json.dumps(row, ensure_ascii=True) + "\n" for row in rows
    ).encode("utf-8")
    with ZipFile(ROOT / ARCHIVE, "w", compression=ZIP_DEFLATED) as archive:
        for name, data in sorted(entries.items()):
            entry = ZipInfo(name)
            entry.compress_type = ZIP_DEFLATED
            archive.writestr(entry, data)
    print(f"Wrote {ROOT / ARCHIVE} ({len(entries)} files)")


if __name__ == "__main__":
    build()
