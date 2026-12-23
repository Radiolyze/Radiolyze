# Internet Usage Strategy

## Goals

- On-prem operation without external data flows
- EU-compliant processing (no PHI leaving the premises)
- Traceable updates and audit trail

## Principles

1. Inference remains local (MedGemma/MedASR).
2. No external API calls from the production network.
3. Internet access only for controlled updates.
4. Telemetry and auto-updates are blocked at the firewall.

## What the Stack Loads from the Internet

- When building: base images, Python and npm packages
- At the first GPU start: the models from Hugging Face (`google/medgemma-1.5-4b-it`, `google/medasr`), kept in the volume `vllm-cache`
- At the first `total` segmentation: the TotalSegmentator weights
- With the Whisper overlay: the Whisper model at the first start
- At the first start without `prod.yml`: demo studies from GitHub (`ORTHANC_SEED_ENABLED=false` prevents it)

Everything else runs without internet access.

## Permitted Egress Connections

- Package and model updates via approved mirrors/registries
- Time windows and change approval required
- Log all downloads (hash + version)

## Model Lifecycle

- Models are mirrored to an internal registry
- Verify signature/checksum
- Approval process required before deployment

## Operations and Monitoring

- Egress proxy/allowlist at the firewall
- Audit logs for update events
- Regular review of dependencies

## Exceptions

- Emergency patches only with security approval
- Document the deviation in the audit log
