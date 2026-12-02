# AI Empathy — proposed engineering update (Dec 1, 2026)

## Confirmed background from team discussion
- Prototypes under consideration: AI Tamagotchi/Tomodachi, branching scenarios, conversation game, interactive narrative, AI-to-AI social world, reflective journaling.
- Research goal: investigate whether teaching and correcting an AI learner can support perspective-taking and reflective social reasoning.
- Open issues: how AI responds to conflicting cultural scripts, whether the AI should push back, how learning progress is represented, and how to measure human learning without defining one culturally universal correct empathy answer.

## Demonstrable output prepared here
- Clickable offline scripted demo: `index.html`
- 10 hypothetical evaluation cases: `model_eval_scenarios.csv`
- Evaluation dimensions and next engineering milestones: `README.md`

## Proposed 10-hour engineering work plan (NOT hours already completed)
1. Scope selection + user flow (1h)
2. Build and polish interactive MVP in Cursor (4h)
3. Model/vendor comparison (2h)
4. Draft and score 10 scenario tests (2h)
5. Team handoff/decision log (1h)

## Suggested next meeting decisions
- One empathy skill for MVP (recommend perspective-taking)
- Whether the first user action is open-ended teaching or multiple choice
- Which failure modes should trigger learner questioning vs hard safety safeguards
- What outcomes the researcher will measure independently of AI feedback
- Whether to compare a teachable AI with a passive AI tutor, keeping content exposure similar
