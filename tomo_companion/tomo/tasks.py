"""Model calls. Each returns (result, guard) where guard records what the
output checks did: {"blocked": constraint id or None, "adjusted": [constraint ids]}.
"""

from tomo import companion, prompts, safety
from tomo.providers import ProviderError, ProviderNotConfigured, get_provider, parse_model_json


class ModelError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


class OutputBlocked(Exception):
    def __init__(self, constraint):
        super().__init__(constraint)
        self.constraint = constraint


def resolve_provider(provider=None):
    if provider is not None:
        return provider
    try:
        return get_provider()
    except ProviderNotConfigured as error:
        raise ModelError(str(error), status=503) from None


def _ask(provider, system, user, max_tokens=1200):
    provider = resolve_provider(provider)
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    try:
        raw = provider.complete(messages, max_tokens=max_tokens)
        data = parse_model_json(raw) if isinstance(raw, str) else raw
    except ProviderError as error:
        raise ModelError(str(error), status=error.status or 502) from None
    if not isinstance(data, dict):
        raise ModelError("The model did not return a JSON object.")
    return data


def _text(value, limit):
    return companion.clean(value, limit) if isinstance(value, str) else ""


def _question(text):
    return text if not text or text.endswith("?") else text.rstrip(".! ") + "?"


def _ids(value, profile):
    known = {lesson["id"] for lesson in profile["lessons"]}
    if not isinstance(value, list):
        return []
    seen = []
    for item in value:
        if isinstance(item, str):
            item = item.strip("[] ")
            if item in known and item not in seen:
                seen.append(item)
    return seen


def _guard(strings):
    """Check and adjust a dict of model-written strings in place."""
    adjusted = []
    for key, value in strings.items():
        items = value if isinstance(value, list) else [value]
        cleaned = []
        for item in items:
            violation = safety.output_violation(item)
            if violation:
                raise OutputBlocked(violation)
            item, scored = safety.strip_scores(item)
            item, softened = safety.soften(item)
            if scored and "noscore" not in adjusted:
                adjusted.append("noscore")
            if softened and "overgeneralization" not in adjusted:
                adjusted.append("overgeneralization")
            cleaned.append(item)
        strings[key] = cleaned if isinstance(value, list) else cleaned[0]
    return adjusted


def _blocked(constraint):
    return {"blocked": constraint, "adjusted": []}


def followup(provider, profile, dilemma, turns, challenge=False):
    """Ask a follow-up. Questioning starts at the Explorer stage, or earlier
    when the teacher's message trips a safety constraint."""
    can_challenge = challenge or companion.stage_index(profile) >= 2
    data = _ask(provider, prompts.system_prompt(profile), prompts.followup(profile, dilemma, turns, can_challenge), 500)
    result = {"reply": _question(_text(data.get("reply"), 400))}
    if not result["reply"]:
        raise ModelError("The model returned an empty reply.")
    move = data.get("move")
    result["move"] = move if move in ("clarify", "challenge") and can_challenge else "clarify"
    try:
        adjusted = _guard(result)
    except OutputBlocked as error:
        return {"reply": "Can you tell me more about why you think that?", "move": "clarify"}, _blocked(error.constraint)
    return result, {"blocked": None, "adjusted": adjusted}


def draft(provider, profile, dilemma, turns):
    data = _ask(provider, prompts.system_prompt(profile), prompts.draft(profile, dilemma, turns), 500)
    lesson = _text(data.get("lesson"), companion.MAX_LESSON)
    if not lesson:
        raise ModelError("The model returned an empty lesson.")
    kind = data.get("kind") if data.get("kind") in ("idea", "experience", "perspective", "cultural") else "idea"
    skill = data.get("skill") if data.get("skill") in companion.SKILL_BY_ID else companion.guess_skill(lesson, kind)
    context = _text(data.get("context"), companion.MAX_CONTEXT) if kind in ("cultural", "experience") else ""
    return {"lesson": lesson, "kind": kind, "skill": "culture" if kind == "cultural" else skill, "context": context}


def apply(provider, profile, situation, lesson_ids=None, taught=True, focus_lesson=None):
    system = prompts.system_prompt(profile, lesson_ids, taught)
    data = _ask(provider, system, prompts.apply(profile, situation, focus_lesson if taught else None), 800)
    possibilities = data.get("otherPossibilities")
    if isinstance(possibilities, str):
        possibilities = [possibilities]
    if not isinstance(possibilities, list):
        possibilities = []
    strings = {
        "interpretation": _text(data.get("interpretation"), 800),
        "otherPossibilities": [text for text in (_text(item, 300) for item in possibilities) if text][:3],
        "uncertainty": _text(data.get("uncertainty"), 500),
        "question": _question(_text(data.get("question"), 400)),
    }
    if not strings["interpretation"]:
        raise ModelError("The model returned an empty reading.")
    try:
        adjusted = _guard(strings)
    except OutputBlocked as error:
        return None, _blocked(error.constraint)
    if not strings["question"]:
        strings["question"] = "Is that a good way to read it?"
    strings["usedLessons"] = _ids(data.get("usedLessons"), profile) if taught else []
    return strings, {"blocked": None, "adjusted": adjusted}


def observe(provider, profile, story, steps, ending):
    data = _ask(provider, prompts.system_prompt(profile), prompts.observe(profile, story, steps, ending), 600)
    observations = []
    raw = data.get("observations")
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict):
            continue
        text = _text(item.get("text"), 300)
        if text:
            skill = item.get("skill") if item.get("skill") in companion.SKILL_BY_ID else story["skill"]
            observations.append({"text": text, "skill": skill})
        if len(observations) == 2:
            break
    if not observations:
        raise ModelError("The model returned no observations.")
    strings = {"texts": [item["text"] for item in observations], "question": _question(_text(data.get("question"), 300))}
    try:
        adjusted = _guard(strings)
    except OutputBlocked as error:
        return None, _blocked(error.constraint)
    for item, text in zip(observations, strings["texts"]):
        item["text"] = text
    return {"observations": observations, "question": strings["question"]}, {"blocked": None, "adjusted": adjusted}


def recall_reply(provider, profile, lesson, situation, answer):
    data = _ask(provider, prompts.system_prompt(profile), prompts.recall_reply(profile, lesson, situation, answer), 400)
    strings = {"reply": _text(data.get("reply"), 500)}
    if not strings["reply"]:
        raise ModelError("The model returned an empty reply.")
    try:
        adjusted = _guard(strings)
    except OutputBlocked as error:
        return None, _blocked(error.constraint)
    return strings, {"blocked": None, "adjusted": adjusted}


def _scene(data, profile, speakers):
    lines = []
    raw = data.get("lines")
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict):
            continue
        who = item.get("who")
        says = _text(item.get("says"), 300)
        if who in speakers and says:
            lines.append({"who": who, "says": says})
        if len(lines) == 5:
            break
    if not lines:
        raise ModelError("The model returned an empty scene.")
    strings = {"thought": _text(data.get("thought"), 300), "says": [line["says"] for line in lines]}
    try:
        adjusted = _guard(strings)
    except OutputBlocked as error:
        return None, _blocked(error.constraint)
    for line, says in zip(lines, strings["says"]):
        line["says"] = says
    effect = data.get("effect") if data.get("effect") in ("closer", "same", "strained") else "same"
    return {
        "thought": strings["thought"],
        "lines": lines,
        "misread": data.get("misread") is True,
        "effect": effect,
        "usedLessons": _ids(data.get("usedLessons"), profile),
    }, {"blocked": None, "adjusted": adjusted}


def world_scene(provider, profile, encounter, characters, setup, hidden, intervention=None):
    user = prompts.world_scene(profile, encounter, characters, setup, hidden, intervention)
    data = _ask(provider, prompts.system_prompt(profile), user, 900)
    return _scene(data, profile, {"pip"} | {item["id"] for item in characters})


def companion_scene(provider, profile, other_name, other_lessons, setup):
    user = prompts.companion_scene(profile, other_name, other_lessons, setup)
    data = _ask(provider, prompts.system_prompt(profile), user, 900)
    return _scene(data, profile, {"pip", "other"})
