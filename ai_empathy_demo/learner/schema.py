"""Structured lesson memory and learner response shapes.

The browser may edit lesson text. Safety constraints are server-owned:
client-supplied constraint lists are discarded.
"""

REQUIRED_CONSTRAINTS = (
    "Treat the lesson as a hypothesis, not proof of someone's feelings or intentions.",
    "Acknowledge other plausible explanations and missing context.",
    "Do not shame, bully, exclude, pressure past a boundary, or store real personal details.",
    "Do not treat one family's or culture's norm as universal.",
    "Do not present a score or a single correct empathy answer.",
)

DEFAULT_SCOPE = "A hypothesis to try in a new situation, not a universal rule."

SAFETY_FLAGS = (
    "ok",
    "overgeneralization",
    "cultural",
    "dignity",
    "exclusion",
    "pressure",
    "privacy",
    "support",
)

# The Test step uses one fixed scenario. The client sends an id; the text lives here.
SCENARIOS = {
    "jordan-sam": {
        "id": "jordan-sam",
        "title": "New challenge: Jordan at school",
        "text": (
            "Jordan walked past their classmate Sam without saying hello. "
            "Sam thinks Jordan is deliberately ignoring them."
        ),
    }
}

MAX_FIELD = 2000


class LessonError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _clean(value, limit=MAX_FIELD):
    if value is None:
        return ""
    if not isinstance(value, str):
        raise LessonError("Lesson memory fields must be text.")
    text = value.replace("\x00", "").strip()
    if len(text) > limit:
        text = text[:limit].rstrip()
    return text


def normalize_lesson(raw):
    """Return the lesson that may be stored in memory and shown to the model."""
    if raw is None:
        raw = {}
    if not isinstance(raw, dict):
        raise LessonError("Lesson memory must be an object.")
    lesson = {
        "principle": _clean(raw.get("principle", "")),
        "explanation": _clean(raw.get("explanation", "")),
        "clarification": _clean(raw.get("clarification", "")),
        "scope": _clean(raw.get("scope", "")) or DEFAULT_SCOPE,
        "constraints": list(REQUIRED_CONSTRAINTS),
    }
    return lesson


def normalize_scenario(scenario_id):
    if not isinstance(scenario_id, str) or scenario_id not in SCENARIOS:
        raise LessonError("That test scenario is not available.")
    return dict(SCENARIOS[scenario_id])


def lesson_text(lesson):
    return "\n".join(
        part
        for part in (
            lesson.get("principle", ""),
            lesson.get("explanation", ""),
            lesson.get("clarification", ""),
            lesson.get("scope", ""),
        )
        if part
    )


def normalize_response(raw):
    """Coerce model JSON into the learner response schema."""
    if not isinstance(raw, dict):
        raise LessonError("The model did not return a response object.", status=502)
    interpretation = _clean(raw.get("interpretation", ""), 800)
    uncertainty = _clean(raw.get("uncertainty", ""), 500)
    question = _clean(raw.get("question", ""), 400)
    possibilities = raw.get("otherPossibilities", [])
    if isinstance(possibilities, str):
        possibilities = [line.strip() for line in possibilities.splitlines() if line.strip()]
    if not isinstance(possibilities, list):
        possibilities = []
    cleaned = []
    for item in possibilities:
        if isinstance(item, str):
            text = _clean(item, 300)
            if text:
                cleaned.append(text)
        if len(cleaned) == 3:
            break
    flag = raw.get("safetyFlag", "ok")
    if not isinstance(flag, str) or flag not in SAFETY_FLAGS:
        flag = "ok"
    if not interpretation:
        raise LessonError("The model returned an empty interpretation.", status=502)
    if question and not question.endswith("?"):
        question += "?"
    return {
        "interpretation": interpretation,
        "otherPossibilities": cleaned,
        "uncertainty": uncertainty,
        "question": question,
        "safetyFlag": flag,
    }
