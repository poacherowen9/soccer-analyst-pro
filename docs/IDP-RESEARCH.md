# Individual Player Development Plan research and design notes

## Purpose

This note records the provenance behind Soccer Performance Lab's coach/player IDP workflow. The platform uses an original, adaptable template informed by public examples. It is **not** an official Colgate University, Swansea City, U.S. Soccer, The FA, or Salem City FC form.

## Verified real-world practice

### Colgate University, Division I athletics

Colgate University's article, *Bridging Coaching and Teaching in Higher Education*, identifies Head Women's Soccer Coach Lyndse Hokanson as a participant in the university's coaching/teaching learning community. It describes an annual tradition in which student-athletes complete detailed development plans, reflect on successes and areas needing improvement, and grade themselves. The article is evidence of a collegiate athlete self-reflection and development-plan practice; it does not publish the actual form or its rating scale.

Source: https://www.colgate.edu/news/stories/bridging-coaching-and-teaching-higher-education

### Swansea City Academy

A Swansea City Academy Head of Academy Goalkeeping role description says the role leads individual goalkeeper development, supports player IDPs, and plans six-week Individual Player Review Meetings with new targets across the four corners. It also refers to technical, tactical, physical and psychological development. This is an official club job description and evidence of the academy's review responsibilities, not a published blank player IDP form.

Source: https://cdn.swanseacity.com/sites/default/files/2025-09/Head%20of%20Academy%20Goalkeeping.pdf#page=2

## Supporting frameworks and public examples

### U.S. Soccer Curriculum

The U.S. Soccer Curriculum's Player Evaluation form uses a 1–5 evaluation across tactical, technical, physical and psychosocial domains, with strengths and weaknesses recorded for each player. This supports the use of a 1–5 coach evaluation across four domains, but it is a squad evaluation grid rather than a complete individual development plan.

Source: https://ossca.org/documents/ossca/coachingeducation/us_soccer_guide_to_coaching.pdf#page=120

### The FA Four Corner Model

The FA describes holistic player development across technical, physical, psychological and social dimensions and emphasizes that the corners interact rather than operate independently. The model is a framework for coach observation and individualized support, not a universal numeric scoring system.

Source: https://www.thefa.com/bootroom/resources/coaching/the-fas-4-corner-model

### Salem City FC public sample IDP

Salem City FC publishes a sample IDP with a 1–5 scale: 1 Developing, 2 Emerging, 3 Competent, 4 Strong, 5 Excellent. It includes current and target ratings, evidence/comments, player strengths, priority development areas, SMART objectives, actions/interventions, success measures, target dates, status, and player self-reflection. This is used as a public sample-template reference only; the document itself does not establish that a professional or college team uses this exact template.

Source: https://salemcityfc.com/wp-content/uploads/2026/07/Sample_IDP.pdf

## Design choices in Soccer Performance Lab

The app combines the documented elements above into its own workflow:

- Four domains: technical, tactical, physical, and psychosocial.
- Separate player self-ratings and coach ratings on a 1–5 scale.
- Evidence/observations alongside coach ratings.
- Position-specific prompts for goalkeeper, centre-back, fullback/wingback, midfield, winger, striker and general roles. These prompts are editable coaching aids, not official club benchmarks.
- Player reflection: strengths, improvement areas, short- and longer-term goals, learning preferences, support needs, enjoyment, pride and confidence.
- Coach objectives: development focus, baseline, measurable target, actions/interventions, success measure, target date, next review date and status.
- Side-by-side player/coach comparisons and historical rating snapshots.
- Match evidence and links to individual training sessions.
- The existing development-plan review history remains available.

The 1–5 labels are a locally adopted rubric informed by the public Salem City FC sample. Coaches should calibrate ratings to the player's age group, maturity, role and competition standard, and should record evidence rather than treating the numbers as objective facts.

## Sharing, privacy and technical limits

The player form is a separate static page at `player-idp.html`. It does not transmit responses. A player downloads a JSON response and returns it to the coach, who imports it into the matching development plan. This export/import handoff is intentional: GitHub Pages is static hosting and the app's data is stored in each browser's local workspace. There is no shared database, account-based synchronization, or automatic cross-device submission.

No paid API, hosted form service, subscription, or third-party storage is used. Coaches should share responses only with the people who need them and should avoid entering unnecessary sensitive personal or medical information.

## Additional source review

### Athletic Club / ACFC individual player development methodology

Athletic Club's development-centre page describes player-owned objectives, coaching-staff actions that create the learning context, grounding level and indicators, and planned review dates. It also describes a quarterly self-assessment model with 10 items rated 1–4, player and coaching-staff perspectives, comments and evidence-based review. The page explicitly marks example data as fictitious. This is a useful professional-club methodology reference, but it is not a published 1–5 form and does not establish that every Athletic Club squad uses the exact illustrated process.

Source: https://acfootballcenter.eus/en/individual-player-development/

### Professional academy psychosocial development research

A published study of an English male professional soccer academy describes pre-season performance profiles for 12 psychosocial skills and characteristics. Players and coaches rated the items independently on a 1–10 scale before the scores were compared. This supports preserving separate player and coach perspectives, while also demonstrating that different programs use different rating scales.

Source: https://doi.org/10.1080/10413200.2025.2589725

### Sierra Surf Soccer Club development guide

The club's public guide describes an initial coach assessment and player self-assessment across technical, tactical, physical and mental attributes, collaborative short- and long-term goals, regular check-ins and end-of-season review. It is a practical club-level example, not a professional or college program.

Source: https://sierrasurfsoccerclub.net/wp-content/uploads/2025/05/compressed_SIERRA-SURF-SOCCER-CLUB-tryout-brochure-2025.pdf.pdf#page=8

These additional sources reinforce the design principles above. They do not change the app's five-point scale or make the app an official template of any cited organization.


## Further professional-club framework review

### Columbus Crew Academy: documented professional academy IDP process

Columbus Crew's official Academy page says each player receives a detailed Individual Development Plan, a goal-setting plan, individualized position-specific and unit training, weekly individual video and game feedback, a physical performance plan, and mental performance seminars. The club reports six IDP meetings per player each year, with parents included in two meetings. This is strong public evidence of an actual professional academy IDP process, but the page does not publish the club's internal form or rating rubric.

Source: https://www.columbuscrew.com/academy/about

### Premier League EPPP: four-corner development framework

The Premier League's official explanation of the Elite Player Performance Plan says academy development is based on the FA Four Corner Model, addressing technical, psychological, physical and social development. It says every academy player has an individual plan tailored to their needs, and each club adapts the model to its own philosophy.

Source: https://www.premierleague.com/en/news/2920464/elite-player-performance-plan-eppp-player-pathway

### Design implications

- Keep the current 1–5 coach/player ratings as a local rubric informed by U.S. Soccer's published 1–5 evaluation grid and the Salem City FC sample. Do not claim the 1–5 descriptors are Columbus Crew's or the Premier League's.
- Retain distinct player and coach scores. Athletic Club's public example uses 1–4 and professional academy research describes other scales, so cross-program numerical equivalence should not be assumed.
- Keep development goals connected to position-specific work, video/match evidence, training interventions and scheduled reviews. Columbus Crew's public process supports these elements.
- Keep the four corners holistic. The current product uses technical, tactical, physical and psychosocial categories; the Premier League/FA model names technical, psychological, physical and social. Tactical skills are represented within the technical/tactical domain, and social/psychosocial content should remain visible in the assessment prompts.
- Treat all public sources as evidence for principles and workflow, not permission to reproduce confidential internal forms.
