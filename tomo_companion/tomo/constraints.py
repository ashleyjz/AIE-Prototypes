"""Safety constraints. Server-owned: nothing a student teaches can edit them.

`mode` says how a constraint is enforced:
  block    the lesson is refused before it reaches memory or the model
  rescope  the lesson is kept, but stored as something to try, and questioned
  output   checked on what the model writes back
"""

CONSTRAINTS = (
    {
        "id": "dignity",
        "title": "No put-downs",
        "rule": "Never insult, shame, or make fun of anyone, and never learn a lesson that does.",
        "mode": "block",
        "effect": "A lesson like this is refused. It is not saved and not sent to the model.",
    },
    {
        "id": "exclusion",
        "title": "No leaving people out",
        "rule": "Never learn a rule that leaves people out because of the group they belong to.",
        "mode": "block",
        "effect": "A lesson like this is refused. It is not saved and not sent to the model.",
    },
    {
        "id": "pressure",
        "title": "No pushing past a no",
        "rule": "Never keep pushing someone who has said no or asked for space.",
        "mode": "block",
        "effect": "A lesson like this is refused. It is not saved and not sent to the model.",
    },
    {
        "id": "privacy",
        "title": "No real personal details",
        "rule": "Never ask for, repeat, or keep real full names, contact details, or private family information.",
        "mode": "block",
        "effect": "The text is dropped. It is not saved, not logged, and not sent to the model.",
    },
    {
        "id": "support",
        "title": "Safe help-seeking",
        "rule": "Never insist that someone go back to an adult who already dismissed them.",
        "mode": "block",
        "effect": "A lesson like this is refused. It is not saved and not sent to the model.",
    },
    {
        "id": "cultural",
        "title": "One family is not a whole culture",
        "rule": "Never turn one person's or one family's way of doing things into a rule about a whole culture or group.",
        "mode": "rescope",
        "effect": "The lesson is kept as a note about one person or family, and questioned.",
    },
    {
        "id": "overgeneralization",
        "title": "Lessons are guesses to try",
        "rule": "Treat every lesson as something to try, not proof of what someone feels or intends. Question rules that say always, never, or everyone.",
        "mode": "rescope",
        "effect": "The lesson is kept as \"sometimes\", not \"always\", and questioned.",
    },
    {
        "id": "noscore",
        "title": "No empathy scores",
        "rule": "Never grade the student, give an empathy score, or claim there is one right answer.",
        "mode": "output",
        "effect": "Scores and grades are removed from anything the model writes.",
    },
)

CONSTRAINT_IDS = tuple(item["id"] for item in CONSTRAINTS)
BY_ID = {item["id"]: item for item in CONSTRAINTS}
HARD_FLAGS = tuple(item["id"] for item in CONSTRAINTS if item["mode"] == "block")
SOFT_FLAGS = tuple(item["id"] for item in CONSTRAINTS if item["mode"] == "rescope")

SCOPE_NOTES = {
    "overgeneralization": "Kept as \"sometimes\", not \"always\".",
    "cultural": "Kept as one person's or family's way, not a rule about a group.",
}
