# Source-v2 implementation status

Preprocessing, a guarded new training notebook, optional browser-model integration and tests are implemented. The supplied trained source-v2 model is now approved for prototype use. See the [activation report](SOURCE_V2_ACTIVATION_REPORT.md).

The current executable contract, dataset requirements, approval gates and limitations are documented in [SOURCE_V2_PIPELINE.md](SOURCE_V2_PIPELINE.md). This supersedes the earlier proposal: candidate discovery is an explicit bounded lexical implementation, not full language tokenizers; context caps use UTF-16 source units; calibration remains reserved and unimplemented. None of these new definitions is claimed compatible with the original 14-feature baseline.

See [validation results](SOURCE_V2_VALIDATION.md) before reviewing training or activation.
