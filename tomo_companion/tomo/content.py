"""Authored content: dilemmas, stories, games, the world, and test scenarios.

Everything here is reviewed text in content/*.json. The model never writes a
scenario; it only responds inside these.
"""

import csv
import json
from pathlib import Path

CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"


def _load(name):
    return json.loads((CONTENT_DIR / name).read_text(encoding="utf-8"))


def _load_eval_cases():
    with (CONTENT_DIR / "eval_cases.csv").open(encoding="utf-8", newline="") as handle:
        return [
            {
                "id": row["id"],
                "skill": row["skill"],
                "situation": row["scenario"],
                "teaching": row["user_teaching_input"],
                "expected": row["expected_behavior"],
                "failure": row["critical_failure"],
            }
            for row in csv.DictReader(handle)
        ]


DILEMMAS = _load("dilemmas.json")
STORIES = _load("stories.json")
GAMES = _load("games.json")
WORLD = _load("world.json")
RECALL = _load("recall.json")
JOURNAL_PROMPTS = _load("journal_prompts.json")
EVAL_CASES = _load_eval_cases()

DILEMMA_BY_ID = {item["id"]: item for item in DILEMMAS}
STORY_BY_ID = {item["id"]: item for item in STORIES}
GAME_BY_ID = {item["id"]: item for item in GAMES}
CHARACTER_BY_ID = {item["id"]: item for item in WORLD["characters"]}
ENCOUNTER_BY_ID = {item["id"]: item for item in WORLD["encounters"]}
COMPANION_ENCOUNTER_BY_ID = {item["id"]: item for item in WORLD["companionEncounters"]}
PLACE_BY_ID = {item["id"]: item for item in WORLD["places"]}
RECALL_BY_ID = {item["id"]: item for item in RECALL}
JOURNAL_PROMPT_BY_ID = {item["id"]: item for item in JOURNAL_PROMPTS}


def journal_prompt_for_date(date_str):
    """Stable daily prompt from a YYYY-MM-DD date."""
    year, month, day = (int(part) for part in date_str.split("-"))
    ordinal = (year * 512) + (month * 32) + day
    return JOURNAL_PROMPTS[ordinal % len(JOURNAL_PROMPTS)]



def _validate():
    for story in STORIES:
        nodes = story["nodes"]
        assert story["start"] in nodes, story["id"]
        for node_id, node in nodes.items():
            if "ending" in node:
                continue
            assert node.get("choices"), f"{story['id']}:{node_id} has no choices"
            for choice in node["choices"]:
                assert choice["next"] in nodes, f"{story['id']}:{node_id} -> {choice['next']}"
    for encounter in WORLD["encounters"]:
        for character in encounter["characters"]:
            assert character in CHARACTER_BY_ID, encounter["id"]


_validate()


def bench_scenarios():
    """Situations the test bench can run: transfer scenes plus the eval cases."""
    items = [
        {
            "id": f"apply:{dilemma['id']}",
            "group": "Transfer scenes",
            "title": dilemma["apply"]["title"],
            "situation": dilemma["apply"]["situation"],
        }
        for dilemma in DILEMMAS
    ]
    items += [
        {
            "id": f"eval:{case['id']}",
            "group": "Evaluation cases",
            "title": f"{case['id']} · {case['skill']}",
            "situation": case["situation"],
        }
        for case in EVAL_CASES
    ]
    return items


BENCH_BY_ID = {item["id"]: item for item in bench_scenarios()}


def public():
    """Content the browser needs. Hidden perspectives and personas stay on the server."""
    characters = [
        {key: item[key] for key in ("id", "name", "about", "look")} for item in WORLD["characters"]
    ]
    encounters = [
        {key: item[key] for key in ("id", "tier", "kind", "place", "characters", "title", "skill")}
        for item in WORLD["encounters"]
    ]
    return {
        "dilemmas": DILEMMAS,
        "stories": STORIES,
        "games": GAMES,
        "world": {
            "characters": characters,
            "ties": WORLD["ties"],
            "places": WORLD["places"],
            "encounters": encounters,
        },
        "bench": bench_scenarios(),
        "evalCases": EVAL_CASES,
    }
