# Reporting and data-quality contract

This document describes what Soccer Performance Lab currently accepts and what its reports are allowed to claim. It is a compatibility guide, not a certification of every export produced by a vendor. Export layouts vary by account, firmware, report type, and user configuration; test a small copy before importing a full match or squad file.

## 1. Import compatibility

| Source / format | Current support | Important boundaries |
|---|---|---|
| Generic GPS / physical-performance summary CSV | Supported when player names match the local roster and the file contains recognized summary headers | This is summary-metric import, not raw sensor-stream processing. |
| Catapult OpenField CTR-style summary CSV | Common summary headers are supported | No direct Catapult account connection or API integration is provided. This does not mean every OpenField export layout is compatible. |
| STATSports Sonra custom summary CSV | Common summary headers are supported | No direct STATSports account connection or API integration is provided. This does not mean every Sonra export layout is compatible. |
| Metrica Sports paired raw Home/Away tracking CSV | Supported by the tracking-data workflow; samples are handled at five-second intervals | The files do not provide official possession labels. Any proximity-based possession values are estimates and must remain labelled as such. |
| Provider tracking CSV | Supported when it follows the documented tracking schema below | A provider name alone does not guarantee compatibility. Confirm the actual column names, units, coordinate convention, and team labels. |
| SoccerTrack v2 GSR annotations | Supported through the separate streaming Python converter | Requires the free `ijson` package and an independently downloaded, permitted source file. The converter output is annotated tracking data, not detector output. |
| Raw Catapult 10 Hz sensor streams | Not supported by the physical-summary importer | Convert to an appropriate summary export before import. |
| Catapult ClearSky positional exports | Not supported by the physical-summary importer | Do not treat the summary CSV workflow as positional tracking ingestion. |
| Direct vendor account/API sync | Not supported | Imports are file-based. Do not advertise a direct integration. |

### Physical-performance CSV

The summary importer supports roster-matched player/athlete names and common summary headers used by generic GPS exports, Catapult OpenField CTR-style reports, and STATSports Sonra custom CSV reports. The CSV parser handles quoted fields, escaped quotes, embedded newlines, and UTF-8 BOM headers.

Common unit handling:
- Distance values expressed in kilometres are converted to metres.
- Maximum-speed values expressed in kilometres per hour are converted to metres per second.
- High-speed-running distance is retained in metres.
- Invalid metric rows and names that do not match the local roster are skipped and counted.

For a configurable export, include a player identifier/name, optional date, total distance, maximum speed, high-speed-running distance, and RPE/sRPE where available. Confirm the units and meaning of each vendor field before mapping it. Do not assume similarly named fields have identical thresholds or collection methods across providers.

### Tracking-data CSV

The documented minimum schema is:

```csv
timestamp,player_id,team,x,y
```

An optional jersey/number column may be included. Coordinates should be normalized to 0–1 or 0–100. Team labels should identify the two sides using supported labels such as `home`/`ours`/`team 1`/`team A` and `away`/`opponent`/`team 2`/`team B`. Unknown or ambiguous team labels must not be silently assigned to a side.

Check the source provider's export documentation for coordinate orientation, pitch dimensions, timestamp units, and whether coordinates refer to player centres or another reference point. A file can be syntactically valid while still being semantically wrong for analysis.

## 2. Evidence and provenance labels

Reports should preserve the distinction between:

- **Imported / measured:** values explicitly present in an uploaded file or a coach-confirmed event.
- **Coach-entered:** labels, ratings, events, possession annotations, or corrections entered by a coach.
- **Estimated:** values derived from a documented heuristic, such as ball-proximity possession.
- **Inferred / descriptive:** patterns calculated from available records, such as shape changes, spacing, or a possible passing combination.
- **Unavailable:** information absent from the source or not supported by the current workflow.

Never promote an estimate or coach-entered label into a measured fact. Retain source markers and review flags in exports wherever the underlying workflow supplies them.

## 3. Report interpretation rules

### Possession

- Explicit possession labels and estimated possession labels must be summarized separately.
- Proximity-based possession is a geometric estimate, not an official event feed or calibrated probability.
- Unlabelled frames remain unlabelled and break possession-transition sequences.
- A transition should only be counted across adjacent labelled samples within the analyzer's documented 30-second maximum gap.

### Team shape and formations

- Width, length, centroid, and nearest-teammate spacing are coordinate-derived measurements.
- Formation estimates require exactly 11 valid positions for the relevant side in a frame.
- In-possession and out-of-possession groupings require an explicit possession label or a clearly marked estimate.
- These measurements describe the supplied positions. They do not, by themselves, prove a tactical instruction, role, or coaching intention.

### Passing and event analytics

- Pass completion and accuracy depend on the completeness and correctness of tagged pass attempts.
- Passing combinations and build-up patterns are review cues derived from coach-entered event tags and their timestamps.
- A possible sequence does not prove uninterrupted possession or an automatically detected tactical pattern.
- Rejected or unconfirmed video suggestions must not be counted as confirmed match events.

### Player and physical reports

- Roster matching is required for physical CSV rows to be associated with a player.
- Missing or invalid rows should be skipped and counted, not silently converted to zero.
- Do not compare provider metrics as if thresholds, sensor placement, sampling frequency, and definitions are identical unless those details have been checked.
- RPE/sRPE, GPS distance, speed, and high-speed-running values are only as reliable as the source export and its mapping.

## 4. Coach review checklist

Before relying on an imported report:

1. Confirm the correct match, date, team, and player roster.
2. Check that each player name maps to the intended roster record.
3. Verify distance and speed units against the original export.
4. Check for missing players, duplicate rows, implausible values, and unexpected zeroes.
5. Confirm tracking coordinates are within the expected pitch range and use the correct attacking direction.
6. Check whether possession is explicit, estimated, or unavailable.
7. Review sample coverage and incomplete frames before interpreting formations or shape.
8. Confirm coach-entered events and player labels against the source footage or notes.
9. Keep the original export and a dated backup so a report can be traced back to its source.

## 5. Known limits and change policy

- CSV compatibility is based on recognized headers and layouts, not a formal vendor certification.
- No direct Catapult or STATSports account/API integration is implied.
- The physical-summary importer does not ingest Catapult 10 Hz sensor streams or ClearSky positional exports.
- Metrica raw tracking imports do not supply official possession labels.
- Tracking-derived tactical metrics are geometric descriptions, not automatic tactical explanations.
- Do not change import units, roster matching, data schemas, or report semantics without regression tests and a documented migration/compatibility decision.

## Source of truth

This guide reflects the current application compatibility notes in the project README. When implementation behavior changes, update this contract and its tests in the same pull request. If this document and the running importer disagree, the implementation and its automated tests must be inspected before making a compatibility claim.
