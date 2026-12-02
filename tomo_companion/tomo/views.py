"""The state the browser renders, derived from a stored profile."""

from datetime import datetime, timezone

from tomo import companion, content, prompts
from tomo.constraints import CONSTRAINTS
from tomo.store import NotFound

MAX_TRAINING_SHOWN = 300


def today_date():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def journal_view(profile):
    """Daily reflective journal: today's prompt, plus past days the user filled in."""
    today = today_date()
    prompt = content.journal_prompt_for_date(today)
    entries = list(profile.get("journal", {}).get("entries") or [])
    today_entry = next((item for item in entries if item.get("date") == today), None)
    past = sorted(
        [item for item in entries if item.get("date") and item["date"] != today],
        key=lambda item: item["date"],
        reverse=True,
    )
    return {
        "today": {
            "date": today,
            "promptId": prompt["id"],
            "prompt": prompt["prompt"],
            "text": today_entry["text"] if today_entry else "",
            "savedAt": today_entry.get("at") if today_entry else None,
        },
        "entries": past,
        "revisits": profile.get("journal", {}).get("revisits") or [],
        "applications": profile.get("journal", {}).get("applications") or [],
        "recall": next_recall(profile),
    }


def look(profile):
    """What is needed to draw a companion."""
    return {
        "name": profile["companion"]["name"],
        "color": profile["companion"]["color"],
        "eyes": profile["companion"]["eyes"],
        **companion.appearance(profile),
    }


def summary(profile):
    return {
        "id": profile["id"],
        "userName": profile["user"]["name"],
        "avatar": profile["user"]["avatar"],
        "look": look(profile),
        "stageName": companion.STAGES[companion.stage_index(profile)]["name"],
        "lessons": len(companion.active_lessons(profile)),
    }


def relationship_label(relationship):
    if relationship.get("open"):
        return "Misunderstanding"
    closeness = relationship.get("closeness", 0)
    if closeness >= 3:
        return "Friends"
    if closeness >= 1:
        return "Getting along"
    if closeness <= -1:
        return "Tense"
    return "Just met" if relationship.get("met") else "Not met yet"


def next_recall(profile):
    """The lesson the companion asks about next, and an unfamiliar situation for it."""
    lessons = companion.active_lessons(profile)
    if not lessons:
        return None
    applications = profile.get("journal", {}).get("applications") or []
    lesson = lessons[len(applications) % len(lessons)]
    used = {item["situationId"] for item in applications}
    unused = [item for item in content.RECALL if item["id"] not in used]
    pool = [item for item in unused if item["skill"] == lesson["skill"]] or unused
    situation = pool[0] if pool else content.RECALL[len(applications) % len(content.RECALL)]
    return {"lessonId": lesson["id"], "lessonText": lesson["text"], "situationId": situation["id"], "situation": situation["situation"]}


def _lessons(profile):
    return [
        {**lesson, "statement": companion.lesson_statement(lesson), "cultural": prompts.is_cultural(lesson)}
        for lesson in profile["lessons"]
    ]


def _world(profile, store):
    world = profile["world"]
    relationships = {}
    for character in content.WORLD["characters"]:
        relationship = world["relationships"].get(character["id"], {"closeness": 0, "open": None, "met": 0})
        relationships[character["id"]] = {**relationship, "label": relationship_label(relationship)}
    ties = []
    for tie in content.WORLD["ties"]:
        key = "|".join(sorted((tie["a"], tie["b"])))
        ties.append({"a": tie["a"], "b": tie["b"], "closeness": tie["closeness"] + world["ties"].get(key, 0)})
    others = []
    for other_id in store.ids():
        if other_id == profile["id"]:
            continue
        try:
            other = store.load(other_id)
        except NotFound:
            continue
        relationship = world["relationships"].get(f"c:{other_id}", {"closeness": 0, "open": None, "met": 0})
        others.append({
            "id": other_id,
            "look": look(other),
            "stageName": companion.STAGES[companion.stage_index(other)]["name"],
            "relationship": {**relationship, "label": relationship_label(relationship)},
        })
    stage = companion.stage_index(profile)
    return {
        "events": list(reversed(world["events"][-60:])),
        "relationships": relationships,
        "ties": ties,
        "others": others,
        "available": [item["id"] for item in content.WORLD["encounters"] if item["tier"] <= stage],
    }


def state(profile, store):
    records = store.read_training(profile["id"])
    numbered = [{"line": position, **record} for position, record in enumerate(records, 1)]
    return {
        "profile": {key: profile[key] for key in ("id", "user", "companion", "createdAt")},
        "look": look(profile),
        "stage": companion.stage_view(profile),
        "skills": companion.skills_view(profile),
        "lessons": _lessons(profile),
        "model": {
            "constraints": [{**item, "triggered": profile["triggers"].get(item["id"], 0)} for item in CONSTRAINTS],
            "prompt": prompts.system_segments(profile),
            "training": {"count": len(numbered), "records": numbered[-MAX_TRAINING_SHOWN:]},
            "changelog": list(reversed(profile["changelog"])),
        },
        "teach": profile["teach"],
        "stories": profile["stories"],
        "games": profile["games"],
        "world": _world(profile, store),
        "journal": journal_view(profile),
    }


def meta():
    """Static vocabulary the browser needs once."""
    return {
        "skills": list(companion.SKILLS),
        "kinds": list(companion.KINDS),
        "stages": [{"name": stage["name"], "unlocks": stage["unlocks"], "behaviour": stage["behaviour"]} for stage in companion.STAGES],
        "options": {
            "colors": list(companion.COMPANION_COLORS),
            "eyes": list(companion.COMPANION_EYES),
            "avatar": {key: list(value) for key, value in companion.AVATAR_OPTIONS.items()},
        },
        "constraints": list(CONSTRAINTS),
    }
