# Video-derived football metric catalogue

Status: **metric specification**. A listed metric is not implemented or validated merely because it appears here. The application must show the metric's source, coverage, prerequisites, uncertainty and review status.

## Evidence labels

- **Direct detection:** object/box observation at a processed timestamp.
- **Track-derived:** calculated from linked detections; inherits all tracking and sampling uncertainty.
- **Pitch-derived:** calculated from calibrated pitch coordinates; unavailable when calibration is invalid.
- **Event candidate:** temporal pattern suggested by video; requires review until event validation passes.
- **Coach-confirmed:** explicitly reviewed and confirmed by a coach.
- **External sensor:** imported GPS/IMU value with source and unit provenance.
- **Unavailable:** prerequisites are missing. Never convert unavailable to zero.

## Metric catalogue

| Metric | Evidence class | Minimum prerequisites | Important limitation |
|---|---|---|---|
| Visible detections / player coverage | Direct detection + reviewed identity | Processed timestamps, reviewed player identity | Describes sampled/processed frames, not invisible intervals |
| Track continuity / fragmentation / ID switches | Track-derived | Dense timestamped detections and anonymous ground-truth IDs for validation | Tracklet continuity does not prove roster identity |
| Roster identity and jersey number | Coach-confirmed or separately validated recognition | Authorized roster mapping and clear visual evidence | Unknown must remain unknown; no identity from proximity alone |
| Team and role classification | Coach-confirmed or separately validated classifier | Reviewed team/role labels | Officials and substitutes can be confused with players |
| Average position / heat map | Pitch-derived | Valid calibration and sufficiently covered track | Do not use screen-space boxes as pitch coordinates |
| Distance covered | Pitch-derived | Dense continuous pitch-space trajectory and validated tracking | Sparse frames undercount paths and cannot establish GPS-grade distance |
| Maximum/average speed | Pitch-derived | Calibrated trajectory, reliable timestamps and sufficient cadence | Sampling smooths peaks; report cadence and uncertainty |
| Acceleration / deceleration | Pitch-derived | High-rate calibrated trajectory with noise filtering and validated timing | Not defensible from sparse frame sampling |
| Sprint count / high-speed running | Pitch-derived | Validated speed thresholds and dense trajectory | Thresholds are context-dependent; video estimate is not equivalent to GPS |
| Team width, length, compactness and spacing | Pitch-derived | Multiple reviewed player positions at the same phase/time | Incomplete visible team invalidates whole-team interpretation |
| Formation by phase | Pitch-derived + coach annotation | Team identity, pitch coordinates, attack direction and possession phase | Must abstain when too few players or unstable structure |
| Possession / ball control | Event candidate | Ball tracking, player association and temporal evidence | Ball proximity alone is not possession |
| Passes / receptions | Event candidate | Ball trajectory, player/ball contact evidence and continuity | Candidate only until event-level benchmark is passed |
| Carries / dribbles | Event candidate | Stable player and ball trajectories over time | Ball/player proximity is not proof of control |
| Shots / shots on target | Event candidate | Ball trajectory, goal geometry and keeper/goal-line context | Camera view and occlusion can make classification impossible |
| Goals | Event candidate then coach-confirmed | Ball crossing goal plane or authoritative event evidence | Do not infer from celebration or scoreboard alone |
| Assists / key passes | Coach-confirmed or validated event chain | Confirmed goal and pass sequence | Requires a declared assist definition |
| Tackles / interceptions / duels | Event candidate | Player interactions and ball-change evidence | Occlusion and contact ambiguity are common |
| Pressures / pressure regains | Event candidate | Calibrated player positions, ball control and tactical definitions | Distance-only proximity is not a confirmed pressure |
| Saves / goalkeeper actions | Event candidate | Verified goalkeeper identity and ball/goal trajectory | Must not confuse goalkeeper with other players |
| Goals, assists, shots, passes completed | Coach-confirmed or validated event source | Confirmed events and explicit definitions | Never infer totals from incomplete video coverage |
| Rating by position/role | Evidence-weighted composite | Validated metrics, role context, adequate per-player coverage | No numeric rating when evidence threshold is not met |

## Rating policy

1. A performance rating is a derived summary, not an objective fact.
2. Every contributing metric must include its definition, unit, source, time coverage, missingness and validation status.
3. Keep coach-entered assessments, confirmed events, automated candidates and external sensor metrics in separate evidence groups.
4. Use position/role-specific weights only when documented and reviewable. Show the contribution of each metric and allow coaches to inspect the underlying clips.
5. Do not penalize a player for missing camera coverage, an unobserved interval, or an unavailable metric.
6. If a critical metric is missing or tracking coverage falls below the predeclared threshold, show **insufficient evidence** rather than a numeric score. If the benchmark has not been passed, any score must be labelled provisional.
7. Do not call a metric “all possible stats.” The available video angle, frame rate, resolution, camera movement and occlusion determine what can be observed.

## Required report fields

Every metric row should expose: value, unit, evidence class, source (video timestamp range / coach / sensor), valid observation count, expected observation count where known, coverage, uncertainty or quality flag, model/app revision, calibration revision, and review state. Every event candidate should link to its supporting clip timestamps and offer confirm, reject or edit actions with an audit trail.
