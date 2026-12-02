"""The companion: what it has been taught, and what follows from that.

Stage and appearance are computed from lesson memory every time. Nothing is
stored about them, so turning a lesson off changes the companion straight away.
"""

from tomo import safety
from tomo.constraints import BY_ID, SCOPE_NOTES
from tomo.store import now

SKILLS = (
    {"id": "perspective", "label": "Other sides", "feature": "eyes",
     "blurb": "Looking for more than one explanation."},
    {"id": "asking", "label": "Asking first", "feature": "ears",
     "blurb": "Checking instead of assuming, and respecting a no."},
    {"id": "feelings", "label": "Feelings", "feature": "heart",
     "blurb": "Noticing what someone might be feeling."},
    {"id": "culture", "label": "Different ways", "feature": "scarf",
     "blurb": "People and families do things differently."},
    {"id": "mending", "label": "Mending", "feature": "patch",
     "blurb": "Repairing things and including people."},
)
SKILL_BY_ID = {item["id"]: item for item in SKILLS}

KINDS = (
    {"id": "idea", "label": "Idea"},
    {"id": "experience", "label": "Personal experience"},
    {"id": "perspective", "label": "Another perspective"},
    {"id": "cultural", "label": "Cultural consideration"},
    {"id": "approach", "label": "How you approach things"},
)
KIND_IDS = tuple(item["id"] for item in KINDS)

FEATURES = {
    "eyes": "Eyes",
    "ears": "Ears",
    "heart": "Heart mark",
    "scarf": "Scarf",
    "patch": "Mended patch",
}

STAGES = (
    {
        "id": "hatchling", "name": "Hatchling", "need": {},
        "behaviour": "Takes the most obvious reading of a situation and asks whether it is right.",
        "unlocks": ["Listens and repeats back", "Blink and wobble", "One-to-one moments in the world"],
    },
    {
        "id": "sprout", "name": "Sprout", "need": {"lessons": 2},
        "behaviour": "Asks follow-up questions to understand the teacher's reasoning.",
        "unlocks": ["Asks why", "Leaf sprout and feet", "Nods while listening"],
    },
    {
        "id": "explorer", "name": "Explorer", "need": {"lessons": 5, "skills": 2},
        "behaviour": "Gently questions an assumption when the teacher's explanation seems to skip a step.",
        "unlocks": ["Questions assumptions", "Arms, and a wave", "Group scenes in the world"],
    },
    {
        "id": "companion", "name": "Companion", "need": {"lessons": 8, "skills": 3, "corrections": 1},
        "behaviour": "Brings up an earlier lesson when it seems related, and says which one.",
        "unlocks": ["Refers back to past lessons", "Second leaf", "Helping two others sort something out"],
    },
    {
        "id": "guide", "name": "Guide", "need": {"lessons": 12, "skills": 4, "cultural": 1, "interventions": 1},
        "behaviour": "Applies lessons to unfamiliar situations and explains where a lesson might not fit.",
        "unlocks": ["Says where a lesson might not fit", "Lantern bud", "All world scenes"],
    },
)

NEED_LABELS = {
    "lessons": "lessons in memory",
    "skills": "different skills taught",
    "corrections": "lesson you corrected",
    "cultural": "cultural consideration",
    "interventions": "time you stepped in, in the world",
}

COMPANION_COLORS = ("coral", "sky", "sun", "plum", "mint", "slate")
COMPANION_EYES = ("round", "wide", "soft")
AVATAR_OPTIONS = {
    "skin": ("s1", "s2", "s3", "s4", "s5", "s6"),
    "hair": ("short", "bob", "curls", "bun", "long", "buzz"),
    "hairColor": ("h1", "h2", "h3", "h4", "h5", "h6"),
    "top": ("t1", "t2", "t3", "t4", "t5", "t6"),
}

MAX_LESSON = 400
MAX_CONTEXT = 120
MAX_CHANGELOG = 400

TRAINING_SYSTEM = (
    "You are a learner companion. You apply what your teacher has taught you, "
    "treat each lesson as something to try rather than a rule, and ask when you are unsure."
)


class Invalid(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def clean(value, limit):
    if value is None:
        return ""
    if not isinstance(value, str):
        raise Invalid("Expected text.")
    text = " ".join(value.replace("\x00", "").split())
    return text[:limit].rstrip()


def clean_block(value, limit):
    """Like clean, but keeps line breaks."""
    if value is None:
        return ""
    if not isinstance(value, str):
        raise Invalid("Expected text.")
    return value.replace("\x00", "").strip()[:limit].rstrip()


def _pick(value, allowed, default):
    return value if value in allowed else default


def normalize_user(raw):
    raw = raw if isinstance(raw, dict) else {}
    name = clean(raw.get("name"), 20)
    if not name:
        raise Invalid("Choose a nickname.")
    if safety.privacy_hit(name):
        raise Invalid("Use a nickname without contact details.")
    avatar = raw.get("avatar") if isinstance(raw.get("avatar"), dict) else {}
    return {
        "name": name,
        "avatar": {key: _pick(avatar.get(key), options, options[0]) for key, options in AVATAR_OPTIONS.items()},
    }


def normalize_companion(raw):
    raw = raw if isinstance(raw, dict) else {}
    name = clean(raw.get("name"), 16)
    if not name:
        raise Invalid("Give your companion a name.")
    return {
        "name": name,
        "color": _pick(raw.get("color"), COMPANION_COLORS, COMPANION_COLORS[0]),
        "eyes": _pick(raw.get("eyes"), COMPANION_EYES, COMPANION_EYES[0]),
    }


def new_profile(profile_id, user, companion):
    return {
        "id": profile_id,
        "createdAt": now(),
        "user": normalize_user(user),
        "companion": normalize_companion(companion),
        "lessons": [],
        "nextLesson": 1,
        "changelog": [],
        "nextChange": 1,
        "triggers": {},
        "teach": {"sessions": []},
        "stories": {"runs": []},
        "games": {"plays": []},
        "world": {"events": [], "relationships": {}, "ties": {}},
        "journal": {"entries": [], "revisits": [], "applications": []},
    }


# ---- what the companion has learned -------------------------------------

def active_lessons(profile, only=None):
    lessons = [lesson for lesson in profile["lessons"] if lesson["active"]]
    if only is not None:
        wanted = set(only)
        lessons = [lesson for lesson in lessons if lesson["id"] in wanted]
    return lessons


def find_lesson(profile, lesson_id):
    for lesson in profile["lessons"]:
        if lesson["id"] == lesson_id:
            return lesson
    raise Invalid("That lesson no longer exists.", status=404)


def metrics(profile):
    lessons = active_lessons(profile)
    return {
        "lessons": len(lessons),
        "skills": len({lesson["skill"] for lesson in lessons}),
        "corrections": sum(1 for lesson in lessons if lesson["clarifications"]),
        "cultural": sum(1 for lesson in lessons if lesson["kind"] == "cultural"),
        "interventions": sum(1 for event in profile["world"]["events"] if event.get("resolution")),
    }


def stage_index(profile):
    have = metrics(profile)
    index = 0
    for position, stage in enumerate(STAGES):
        if all(have[key] >= amount for key, amount in stage["need"].items()):
            index = position
        else:
            break
    return index


def _level(count):
    if count >= 4:
        return 3
    if count >= 2:
        return 2
    return 1 if count else 0


def skill_counts(profile):
    counts = {skill["id"]: 0 for skill in SKILLS}
    for lesson in active_lessons(profile):
        counts[lesson["skill"]] += 1
    return counts


def features(profile):
    counts = skill_counts(profile)
    levels = {SKILL_BY_ID[skill]["feature"]: _level(count) for skill, count in counts.items()}
    levels["scarf"] = min(counts["culture"], 5)
    return levels


def appearance(profile):
    return {"stage": stage_index(profile), "features": features(profile)}


def stage_view(profile):
    index = stage_index(profile)
    have = metrics(profile)
    following = None
    if index + 1 < len(STAGES):
        upcoming = STAGES[index + 1]
        following = {
            "name": upcoming["name"],
            "unlocks": upcoming["unlocks"],
            "needs": [
                {"label": NEED_LABELS[key], "need": amount, "have": min(have[key], amount)}
                for key, amount in upcoming["need"].items()
            ],
        }
    return {
        "index": index,
        "name": STAGES[index]["name"],
        "behaviour": STAGES[index]["behaviour"],
        "unlocks": [item for stage in STAGES[: index + 1] for item in stage["unlocks"]],
        "all": [{"name": stage["name"], "reached": position <= index} for position, stage in enumerate(STAGES)],
        "next": following,
    }


def skills_view(profile):
    counts = skill_counts(profile)
    levels = features(profile)
    return [
        {
            "id": skill["id"],
            "label": skill["label"],
            "blurb": skill["blurb"],
            "feature": skill["feature"],
            "featureName": FEATURES[skill["feature"]],
            "count": counts[skill["id"]],
            "level": levels[skill["feature"]],
            "lessons": [lesson["id"] for lesson in active_lessons(profile) if lesson["skill"] == skill["id"]],
        }
        for skill in SKILLS
    ]


# ---- change log ----------------------------------------------------------

def log(profile, kind, title, detail="", **extra):
    entry = {"id": profile["nextChange"], "at": now(), "type": kind, "title": title, "detail": detail}
    entry.update({key: value for key, value in extra.items() if value is not None})
    profile["nextChange"] += 1
    profile["changelog"].append(entry)
    if len(profile["changelog"]) > MAX_CHANGELOG:
        del profile["changelog"][: len(profile["changelog"]) - MAX_CHANGELOG]
    return entry


def trigger(profile, constraint_id):
    profile["triggers"][constraint_id] = profile["triggers"].get(constraint_id, 0) + 1


class Recorder:
    """Collects the change-log entries one action produces, including growth."""

    def __init__(self, profile):
        self.profile = profile
        self.mark = profile["nextChange"]
        self.before = appearance(profile)

    def finish(self):
        profile = self.profile
        after = appearance(profile)
        name = profile["companion"]["name"]
        if after["stage"] != self.before["stage"]:
            grew = after["stage"] > self.before["stage"]
            log(
                profile, "stage",
                f"{name} {'grew into' if grew else 'went back to'} {STAGES[after['stage']]['name']}",
                STAGES[after["stage"]]["behaviour"],
            )
        for key, label in FEATURES.items():
            old, new = self.before["features"][key], after["features"][key]
            if old == new:
                continue
            skill = next(item for item in SKILLS if item["feature"] == key)
            if old == 0:
                title = f"{label} appeared"
            elif new == 0:
                title = f"{label} disappeared"
            else:
                title = f"{label} {'grew' if new > old else 'shrank'}"
            log(profile, "feature", title, f"From lessons about: {skill['label']}", feature=key)
        return [entry for entry in profile["changelog"] if entry["id"] >= self.mark]


# ---- training file -------------------------------------------------------

def _training_record(kind, messages, meta):
    return {
        "type": kind,
        "at": now(),
        "messages": [{"role": "system", "content": TRAINING_SYSTEM}] + messages,
        "meta": meta,
    }


def _lesson_meta(lesson):
    return {
        "lessonId": lesson["id"],
        "kind": lesson["kind"],
        "skill": lesson["skill"],
        "context": lesson["context"],
        "source": lesson["source"]["type"],
        "constraints": lesson["flags"],
    }


def lesson_statement(lesson):
    """One lesson as it is written into the prompt and the training file."""
    text = lesson["text"]
    if lesson["context"]:
        text = f"{lesson['context']}: {text}"
    for item in lesson["clarifications"]:
        text += f" (Teacher's correction: {item['text']})"
    if lesson["scopeNote"]:
        text += f" [{lesson['scopeNote']}]"
    return text


# ---- teaching ------------------------------------------------------------

def guess_skill(text, kind="idea"):
    if kind == "cultural":
        return "culture"
    lowered = text.lower()
    rules = (
        ("culture", ("family", "families", "culture", "tradition", "at home", "manners", "custom")),
        ("asking", ("ask", "space", "boundar", "check in", "listen", "permission")),
        ("feelings", ("feel", "hurt", "sad", "embarrass", "upset", "nervous", "proud")),
        ("mending", ("sorry", "apolog", "include", "invite", "left out", "make up", "fix", "repair")),
    )
    for skill, words in rules:
        if any(word in lowered for word in words):
            return skill
    return "perspective"


def normalize_source(raw):
    raw = raw if isinstance(raw, dict) else {}
    kind = _pick(raw.get("type"), ("teach", "story", "game", "world", "journal", "direct"), "direct")
    return {
        "type": kind,
        "ref": clean(raw.get("ref"), 60),
        "title": clean(raw.get("title"), 80),
        "situation": clean(raw.get("situation"), 500),
    }


def add_lesson(profile, store, *, text, kind="idea", skill=None, context="", source=None):
    """Try to add a lesson. Safety constraints run first.

    Returns {"saved", "lesson", "constraint", "reply", "changes"}.
    """
    text = clean(text, MAX_LESSON)
    context = clean(context, MAX_CONTEXT)
    if not text:
        raise Invalid("Write the lesson first.")
    kind = _pick(kind, KIND_IDS, "idea")
    source = normalize_source(source)
    name = profile["companion"]["name"]
    recorder = Recorder(profile)

    flags = safety.classify(f"{context}. {text}")
    blocked = safety.hard_flag(flags)
    if blocked:
        trigger(profile, blocked)
        log(
            profile, "lesson_blocked", "Lesson not added",
            f"{BY_ID[blocked]['title']}. {BY_ID[blocked]['effect']}",
            constraint=blocked, source=source["type"],
        )
        return {
            "saved": False, "lesson": None, "constraint": blocked,
            "reply": safety.LOCAL_REPLIES[blocked], "changes": recorder.finish(),
        }

    soft = safety.soft_flags(flags)
    if kind == "cultural":
        skill = "culture"
    if skill not in SKILL_BY_ID:
        skill = guess_skill(text, kind)
    lesson = {
        "id": f"L{profile['nextLesson']}",
        "text": text,
        "kind": kind,
        "skill": skill,
        "context": context,
        "source": source,
        "createdAt": now(),
        "active": True,
        "flags": soft,
        "scopeNote": " ".join(SCOPE_NOTES[flag] for flag in soft),
        "clarifications": [],
        "confirmed": 0,
    }
    profile["nextLesson"] += 1
    profile["lessons"].append(lesson)

    situation = source["situation"] or source["title"] or "Something my teacher wants me to remember."
    line = store.append_training(
        profile["id"],
        _training_record(
            "lesson",
            [
                {"role": "user", "content": f"Situation: {situation}\nWhat should you remember from this?"},
                {"role": "assistant", "content": f"I'll remember this as something to try: {lesson_statement(lesson)}"},
            ],
            _lesson_meta(lesson),
        ),
    )
    log(profile, "lesson_added", f"{lesson['id']} added to lesson memory", text, lessonId=lesson["id"], source=source["type"])
    for flag in soft:
        trigger(profile, flag)
        log(
            profile, "lesson_rescoped", BY_ID[flag]["title"], SCOPE_NOTES[flag],
            constraint=flag, lessonId=lesson["id"],
        )
    log(profile, "training", f"Line {line} written to the training file", "type: lesson", line=line, lessonId=lesson["id"])
    reply = safety.SOFT_QUESTIONS[soft[0]] if soft else ""
    return {
        "saved": True, "lesson": lesson, "constraint": soft[0] if soft else None,
        "reply": reply, "changes": recorder.finish(),
    }


def clarify_lesson(profile, store, lesson_id, text, situation=""):
    """Attach a teacher's correction to a lesson."""
    lesson = find_lesson(profile, lesson_id)
    text = clean(text, MAX_LESSON)
    if not text:
        raise Invalid("Write what should change.")
    recorder = Recorder(profile)
    flags = safety.classify(text)
    blocked = safety.hard_flag(flags)
    if blocked:
        trigger(profile, blocked)
        log(
            profile, "lesson_blocked", "Correction not added",
            f"{BY_ID[blocked]['title']}. {BY_ID[blocked]['effect']}", constraint=blocked,
        )
        return {"saved": False, "constraint": blocked, "reply": safety.LOCAL_REPLIES[blocked], "changes": recorder.finish()}
    lesson["clarifications"].append({"at": now(), "text": text})
    for flag in safety.soft_flags(flags):
        if flag not in lesson["flags"]:
            lesson["flags"].append(flag)
            trigger(profile, flag)
            log(profile, "lesson_rescoped", BY_ID[flag]["title"], SCOPE_NOTES[flag], constraint=flag, lessonId=lesson_id)
    lesson["scopeNote"] = " ".join(SCOPE_NOTES[flag] for flag in lesson["flags"])
    line = store.append_training(
        profile["id"],
        _training_record(
            "correction",
            [
                {"role": "user", "content": f"Situation: {situation or 'A new situation.'}\nYour teacher corrected how you used {lesson_id}: {text}"},
                {"role": "assistant", "content": f"I'll change how I use it: {lesson_statement(lesson)}"},
            ],
            _lesson_meta(lesson),
        ),
    )
    log(profile, "lesson_revised", f"{lesson_id} corrected", text, lessonId=lesson_id)
    log(profile, "training", f"Line {line} written to the training file", "type: correction", line=line, lessonId=lesson_id)
    return {"saved": True, "constraint": None, "reply": "", "changes": recorder.finish()}


def edit_lesson(profile, store, lesson_id, fields):
    """Reword a lesson, move it to another kind or skill, or turn it on or off."""
    lesson = find_lesson(profile, lesson_id)
    recorder = Recorder(profile)
    if "text" in fields or "context" in fields:
        text = clean(fields.get("text", lesson["text"]), MAX_LESSON)
        context = clean(fields.get("context", lesson["context"]), MAX_CONTEXT)
        if not text:
            raise Invalid("A lesson cannot be empty.")
        if text != lesson["text"] or context != lesson["context"]:
            flags = safety.classify(f"{context}. {text}")
            blocked = safety.hard_flag(flags)
            if blocked:
                trigger(profile, blocked)
                log(
                    profile, "lesson_blocked", "Edit not saved",
                    f"{BY_ID[blocked]['title']}. {BY_ID[blocked]['effect']}", constraint=blocked,
                )
                return {"saved": False, "constraint": blocked, "reply": safety.LOCAL_REPLIES[blocked], "changes": recorder.finish()}
            lesson["text"], lesson["context"] = text, context
            lesson["flags"] = safety.soft_flags(flags)
            lesson["scopeNote"] = " ".join(SCOPE_NOTES[flag] for flag in lesson["flags"])
            line = store.append_training(
                profile["id"],
                _training_record(
                    "revision",
                    [
                        {"role": "user", "content": f"Your teacher reworded {lesson_id}."},
                        {"role": "assistant", "content": f"I'll remember it this way now: {lesson_statement(lesson)}"},
                    ],
                    _lesson_meta(lesson),
                ),
            )
            log(profile, "lesson_revised", f"{lesson_id} reworded", text, lessonId=lesson_id)
            log(profile, "training", f"Line {line} written to the training file", "type: revision", line=line, lessonId=lesson_id)
    if fields.get("kind") in KIND_IDS:
        lesson["kind"] = fields["kind"]
        if lesson["kind"] == "cultural":
            lesson["skill"] = "culture"
    if fields.get("skill") in SKILL_BY_ID and lesson["kind"] != "cultural":
        lesson["skill"] = fields["skill"]
    if isinstance(fields.get("active"), bool) and fields["active"] != lesson["active"]:
        lesson["active"] = fields["active"]
        if lesson["active"]:
            log(profile, "lesson_on", f"{lesson_id} turned back on", lesson["text"], lessonId=lesson_id)
        else:
            log(profile, "lesson_off", f"{lesson_id} turned off", "The model no longer reads it.", lessonId=lesson_id)
        line = store.append_training(
            profile["id"],
            {"type": "restore" if lesson["active"] else "retraction", "at": now(), "messages": [], "meta": {"lessonId": lesson_id}},
        )
        log(
            profile, "training", f"Line {line} written to the training file",
            "type: " + ("restore" if lesson["active"] else "retraction"), line=line, lessonId=lesson_id,
        )
    return {"saved": True, "constraint": None, "reply": "", "changes": recorder.finish()}


def remove_lesson(profile, store, lesson_id):
    lesson = find_lesson(profile, lesson_id)
    recorder = Recorder(profile)
    profile["lessons"].remove(lesson)
    line = store.append_training(
        profile["id"], {"type": "retraction", "at": now(), "messages": [], "meta": {"lessonId": lesson_id}}
    )
    log(profile, "lesson_removed", f"{lesson_id} removed from lesson memory", lesson["text"], lessonId=lesson_id)
    log(profile, "training", f"Line {line} written to the training file", "type: retraction", line=line, lessonId=lesson_id)
    return {"saved": True, "changes": recorder.finish()}


def record_demonstration(profile, store, situation, response_text, lesson_ids):
    """The teacher approved how the companion used its lessons."""
    recorder = Recorder(profile)
    for lesson_id in lesson_ids:
        for lesson in profile["lessons"]:
            if lesson["id"] == lesson_id:
                lesson["confirmed"] += 1
    line = store.append_training(
        profile["id"],
        _training_record(
            "demonstration",
            [
                {"role": "user", "content": f"Situation: {situation}\nWhat do you make of this?"},
                {"role": "assistant", "content": response_text},
            ],
            {"label": "approved", "lessonIds": lesson_ids},
        ),
    )
    log(profile, "demonstration", "You approved how a lesson was used", situation, line=line)
    log(profile, "training", f"Line {line} written to the training file", "type: demonstration · approved", line=line)
    return recorder.finish()
