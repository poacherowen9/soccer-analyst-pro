# Individual Development Plan (IDP) research and design notes

Reviewed 11 December 2026. This document distinguishes publicly documented club practice from general coaching templates. It does not claim that one club's private form or rating rubric has been copied.

## Strongest club and governing-body references

### Columbus Crew Academy: documented professional academy IDP process

Columbus Crew's official Academy page describes individual player development as a core part of its professional academy. The club says each player receives a detailed Individual Development Plan, goal-setting plan, individualized position-specific and unit training, weekly individual video and game feedback, a physical performance plan, and mental performance seminars. The club reports six IDP meetings per player each year, with parents included in two meetings.

Source: https://www.columbuscrew.com/academy/about

Use in this product: include player-specific goals and review history; link development priorities to position-specific and unit training; allow video/match evidence to support coach feedback; and support recurring review meetings.

Important boundary: the Crew page describes its process, not a downloadable copy of the club's internal IDP form or its private scoring rubric.

### Premier League EPPP: four-corner development framework

The Premier League's official explanation of the Elite Player Performance Plan says academy development is based on the FA Four Corner Model: technical, psychological, physical and social development. It also says each academy player has a development plan tailored to individual needs, with academic and personal development included, and that each club adapts the model to its own philosophy.

Source: https://www.premierleague.com/en/news/2920464/elite-player-performance-plan-eppp-player-pathway

Use in this product: keep development holistic; preserve separate technical, tactical, physical and psychological/social ratings; and allow club-specific competencies and position profiles.

### U.S. Soccer coaching curriculum: explicit 1–5 evaluation form

The U.S. Soccer Guide to Coaching includes a player evaluation form with a 1-to-5 evaluation across tactical, technical, physical and psychosocial areas, plus strengths and weaknesses.

Source: https://ossca.org/documents/ossca/coachingeducation/us_soccer_guide_to_coaching.pdf#page=120

Use in this product: a 1–5 scale is supported by a U.S. Soccer coaching resource. Keep the four domains visible and include strengths and development areas. Do not assume every club uses the same numerical definitions.

### Athletic Club methodology: player ownership and two-way self-assessment

Athletic Club's ACFC development methodology describes player-owned objectives, coaching-staff actions, evidence-based reviews and automatic review dates. Its public example shows quarterly player self-assessment and coaching-staff cross-reading, with a 10-item 1–4 rubric. The page describes example data as fictitious.

Source: https://acfootballcenter.eus/en/individual-player-development/

Use in this product: the player should help own the objective, while staff define the environment and actions; player and coach views should be compared, not silently averaged; and each objective needs evidence, next actions and a review date. Do not copy Athletic Club's 1–4 scale into a 1–5 product without making the difference explicit.

## Supporting examples and research

- Salem City FC's public sample IDP uses a 1–5 scale and describes player ownership, four-corner assessment, measurable objectives and review. It is a useful published sample, but not evidence of a professional club's internal form: https://salemcityfc.com/wp-content/uploads/2026/07/Sample_IDP.pdf
- A study of measurement and development practices in English professional football academies describes club-specific assessment frameworks, player self-review, coach observation and position/age-related assessment. It cautions against treating one rating scale as universal: https://doi.org/10.1080/02640414.2023.2289758

## Recommended design for Soccer Performance Lab

### Rating scale

Use a consistent 1–5 scale with written anchors:
1. Developing: currently needs frequent support.
2. Emerging: demonstrates the behaviour inconsistently.
3. Competent: demonstrates the expected behaviour consistently for the player's age and level.
4. Strong: demonstrates the behaviour reliably under pressure and in varied contexts.
5. Excellent: a consistent strength that positively influences performance at this level.

These are product rubric definitions, not a claim that Columbus Crew, the Premier League, Athletic Club or U.S. Soccer uses these exact labels. Always rate against age, stage, role and position. A number without match/training evidence is not a complete assessment.

### Player and coach workflow

1. Player completes a self-assessment, describing strengths, development needs, confidence, goals and evidence.
2. Coach completes a separate assessment with ratings, observed examples and context.
3. The platform displays differences between player and coach ratings for discussion. It must not silently average away disagreement.
4. Player and coach agree one to three priorities, each with an observable starting point, measurable target, action plan, training link, owner and review date.
5. Review notes preserve previous ratings and evidence so progression can be compared over time.

### Position-specific competency profiles

Build editable profiles rather than one fixed universal checklist:
- Goalkeeper: set position, handling, distribution, communication, starting position, decision-making and 1v1 actions.
- Centre-back: scanning, body orientation, defending space, aerial timing, duels, line management and progressive distribution.
- Full-back/wing-back: 1v1 defending, recovery runs, receiving under pressure, overlap/underlap timing, crossing and transition decisions.
- Central midfielder: scanning, receiving between lines, body shape, pressure resistance, passing range, covering and transition decisions.
- Wide forward: 1v1 attacking, movement behind, combination play, pressing angle, crossing/cutbacks and finishing.
- Centre-forward: movement, link play, pressing cues, box positioning, finishing and aerial/physical duels.

These are suggested editable assessment domains, not claims about a named club's private rubric.

### Evidence and safeguarding

- Label each observation's source: match, training, player reflection, coach observation or authorized data import.
- Keep player-entered and coach-entered ratings distinct.
- Do not infer psychological traits, medical status, injury risk or readiness from a score.
- Limit sensitive personal information. Keep health and availability notes factual and separate from technical/tactical assessment.
- Keep the static-site architecture honest: player submissions are exported by the player and imported by the coach. They do not sync automatically across devices because GitHub Pages has no application database.

## Current product implementation notes

The app already has coach-created IDPs, four-corner ratings, review history, a separate player self-assessment page, JSON export/import, and IDP-to-training session generation. The player form and coach workspace are local-first. A player response must be intentionally shared and imported; the app does not transmit it to the coach automatically.

Before describing the IDP workflow as complete, test:
- player self-assessment validation and JSON export;
- import into the correct player's development plan;
- rejection of invalid ratings and malformed files;
- comparison of player and coach ratings without overwriting either;
- review-history retention after subsequent updates;
- position-specific skill selection and editable custom competencies;
- keyboard and mobile usability.
