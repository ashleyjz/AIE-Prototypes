"""Turn a lesson memory and the fixed test scenario into Pip's response."""

from learner.prompt import build_messages
from learner.providers import ProviderError, ProviderNotConfigured, get_provider, parse_model_json
from learner.safety import classify_lesson, enforce_output, hard_flag, local_response
from learner.schema import LessonError, normalize_lesson, normalize_response, normalize_scenario


def respond(payload, provider=None):
    if not isinstance(payload, dict):
        raise LessonError("Request body must be an object.")
    lesson = normalize_lesson(payload.get("lessonMemory"))
    if not lesson["principle"]:
        raise LessonError("Write a lesson principle before Pip tries to use it.")
    scenario = normalize_scenario(payload.get("scenarioId"))
    flags = classify_lesson(lesson)
    blocked = hard_flag(flags)
    forwarded = False
    adjusted = False

    if blocked:
        response = local_response(blocked)
    else:
        if provider is None:
            try:
                provider = get_provider()
            except ProviderNotConfigured as error:
                raise LessonError(str(error), status=503) from None
        try:
            raw = provider.complete(build_messages(lesson, scenario, flags))
            parsed = parse_model_json(raw) if isinstance(raw, str) else raw
            response = normalize_response(parsed)
        except ProviderError as error:
            raise LessonError(str(error), status=error.status or 502) from None
        except LessonError:
            raise
        response, adjusted = enforce_output(response, flags)
        forwarded = True

    echo = dict(lesson)
    if "privacy" in flags:
        echo["principle"] = ""
        echo["explanation"] = ""
        echo["clarification"] = ""

    return {
        "learnerResponse": response,
        "lessonMemory": echo,
        "scenario": scenario,
        "safety": {
            "inputFlags": flags,
            "forwardedToModel": forwarded,
            "outputAdjusted": adjusted,
        },
    }
