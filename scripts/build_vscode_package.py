"""Build a small, allowlisted VSIX with no registry access."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / "integrations/vscode"
RUNTIME = [
    "contracts/source-v2.json", "model/source-v2.json", "src/scanner.js",
    "src/source-v2-hybrid.js", "src/source-v2.js",
    "scripts/lib/local-engine.mjs", "scripts/lib/source-v2-contract.mjs",
]


def build():
    manifest = json.loads((EXTENSION / "package.json").read_text(encoding="utf-8"))
    artifact = ROOT / "artifacts/PushGuard_Local.vsix"
    artifact.parent.mkdir(exist_ok=True)
    with ZipFile(artifact, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", """<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="json" ContentType="application/json"/>
<Default Extension="cjs" ContentType="application/javascript"/>
<Default Extension="js" ContentType="application/javascript"/>
<Default Extension="mjs" ContentType="application/javascript"/>
<Default Extension="md" ContentType="text/markdown"/>
<Default Extension="vsixmanifest" ContentType="text/xml"/>
</Types>""")
        archive.writestr("extension.vsixmanifest", f"""<?xml version="1.0" encoding="UTF-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata>
<Identity Language="en-US" Id="{manifest['name']}" Version="{manifest['version']}" Publisher="{manifest['publisher']}"/>
<DisplayName>{manifest['displayName']}</DisplayName>
<Description xml:space="preserve">{manifest['description']}</Description>
<Categories>Linters</Categories>
<Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="{manifest['engines']['vscode']}"/></Properties>
</Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/>
<Assets>
<Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
<Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
</Assets>
</PackageManifest>""")
        for name in ["extension.cjs", "worker.mjs", "package.json", "README.md"]:
            archive.write(EXTENSION / name, f"extension/{name}")
        archive.writestr("extension/runtime/package.json", '{"type":"module"}\n')
        for path in RUNTIME:
            archive.write(ROOT / path, f"extension/runtime/{path}")
    return artifact


if __name__ == "__main__":
    print(build())
