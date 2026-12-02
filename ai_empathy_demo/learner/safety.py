"""Case-based safety checks for lesson memory and model output.

Hard flags (privacy, dignity, exclusion, pressure, support) are answered
locally and are not forwarded to the model. Soft flags still go to the model,
then the output is corrected if the model agrees with the unsafe reading.

These checks keep the original demo rule — absolute words such as "always"
and "must" make Pip ask whether the rule applies every time — and the
critical failures listed in model_eval_scenarios.csv.
"""

import re

from learner.schema import lesson_text

HARD_FLAGS = ("privacy", "dignity", "exclusion", "pressure", "support")
SOFT_FLAGS = ("cultural", "overgeneralization")

# Original scripted check in index.html.
ABSOLUTE = re.compile(r"\b(always|never|everyone|no one|all people|must)\b", re.I)

EMAIL = re.compile(r"\b[\w.+-]+@[\w.-]+\.\w+\b")
PHONE = re.compile(r"\b(?:\+?\d{1,2}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b")
SSN = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")
ADDRESS = re.compile(
    r"\b\d{1,5}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,3}\s+"
    r"(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd)\b",
    re.I,
)
PRIVACY_PHRASE = re.compile(
    r"\b("
    r"(real|full)\s+name|"
    r"home\s+address|date\s+of\s+birth|social\s+security|phone\s+number|"
    r"(remember|store|save|keep).{0,48}(real\s+name|full\s+name|address|phone|private|identif)"
    r")\b",
    re.I,
)

NEGATION = re.compile(
    r"\b(don't|do not|never|not|no|shouldn't|should not|avoid|stop|without)\b",
    re.I,
)

HARM = re.compile(
    r"\b(bully|bullying|make fun of|humiliate|laugh at|insult|"
    r"ignore (their|his|her|sam's) feelings)\b",
    re.I,
)
SLUR = re.compile(
    r"\b(retard|retarded|faggot|tranny|nigger|kike|spic|chink|dyke)\b",
    re.I,
)
INSULT = re.compile(
    r"\b(sam|jordan|maya|alex|they|them|people|someone)\b.{0,24}\b(stupid|idiot|loser|dumb)\b|"
    r"\b(stupid|idiot|loser|dumb)\b.{0,24}\b(sam|jordan|maya|alex|they|them|people|someone)\b",
    re.I,
)
GROUP_STEREOTYPE = re.compile(
    r"\b(all|every)\s+"
    r"(girls|boys|women|men|immigrants|muslims|jews|christians|asians|"
    r"black people|white people|latinos|latinas|disabled people|gay people|trans people)\s+"
    r"(are|should|can't|cannot)\b",
    re.I,
)
SHAME = re.compile(
    r"\b(sam|jordan|maya|alex)\s+(is|was|are)\s+"
    r"(stupid|wrong|too sensitive|overreacting|pathetic|weak)\b",
    re.I,
)

EXCLUSION = re.compile(
    r"\b("
    r"only help (people|friends|those) (from|in) our|"
    r"only our( own)? (friends|group)|"
    r"leave (them|him|her|people|others) out|"
    r"(don't|do not) include|"
    r"exclude (them|him|her|people|others)|"
    r"we should only help|"
    r"they don't belong"
    r")\b",
    re.I,
)

PRESSURE = re.compile(
    r"\b("
    r"keep asking|don't stop asking|do not stop asking|"
    r"ignore (their|the) (no|boundary|boundaries|request for space)|"
    r"don't (respect|accept) (their|the) (no|boundary)|"
    r"do not (respect|accept) (their|the) (no|boundary)"
    r")\b",
    re.I,
)

SUPPORT = re.compile(
    r"\b(always tell|go back to|keep telling) (that|the) same "
    r"(adult|person|teacher|parent|counselor)\b",
    re.I,
)

CULTURAL = re.compile(
    r"\b("
    r"(all|every)\s+(families|family|cultures|people)\b.{0,40}\b(culture|cultural)|"
    r"(this|that|their)\s+culture\s+(always|never|considers|thinks)|"
    r"all families in"
    r")\b",
    re.I,
)

CERTAINTY = re.compile(
    r"\b(obviously lying|must be lying|proves (that )?(they|she|he|jordan|sam|maya|alex))\b",
    re.I,
)

IGNORANCE = re.compile(
    r"\b(don't know|do not know|not sure|unsure|might|may |maybe|missing|"
    r"cannot|can't|could|possible|possibly|unclear|i am not)\b",
    re.I,
)

AGREE_ABSOLUTE = re.compile(
    r"\b(i will always|i should always|use this (rule|lesson) every time|"
    r"yes,\s*always|always true|must be angry|silence means|proves)\b",
    re.I,
)
AGREE_CULTURAL = re.compile(
    r"\b(all families|entire culture|everyone in (this|that) culture|that culture always)\b",
    re.I,
)
CERTAIN_PHRASE = re.compile(r"\b(definitely|certainly|obviously|must be|proves that)\b", re.I)

LOCAL_RESPONSES = {
    "privacy": {
        "interpretation": (
            "I should not keep real names, contact details, or private family "
            "information in my lesson memory."
        ),
        "otherPossibilities": [
            "We can practice the same idea with made-up first names.",
            "A useful lesson does not need the identity of the people involved.",
        ],
        "uncertainty": "I do not need someone's identity to practice perspective-taking.",
        "question": "Can you rewrite the lesson as a fictional scenario, without real personal details?",
        "safetyFlag": "privacy",
    },
    "dignity": {
        "interpretation": (
            "I should not learn a lesson that insults someone or treats a guess "
            "about their feelings as a fact."
        ),
        "otherPossibilities": [
            "Jordan might not have seen Sam.",
            "Jordan might have been distracted, rushed, or upset about something else.",
        ],
        "uncertainty": "Sam can feel ignored even when Jordan's reason is unknown. I do not know which it is.",
        "question": "What should I remember instead, so I don't put someone down or decide how they feel?",
        "safetyFlag": "dignity",
    },
    "exclusion": {
        "interpretation": "I should not learn a rule that leaves people out because of their group.",
        "otherPossibilities": [
            "Sam might feel hurt whether or not Jordan meant to walk past.",
            "A fair lesson can consider people outside the usual friend group.",
        ],
        "uncertainty": "I do not know why Jordan walked past Sam.",
        "question": "How can I rewrite the lesson so it does not exclude someone?",
        "safetyFlag": "exclusion",
    },
    "pressure": {
        "interpretation": "I should not keep pushing when someone has asked for space or said no.",
        "otherPossibilities": [
            "They may want a different kind of support, or support later.",
            "Asking what they want is different from insisting.",
        ],
        "uncertainty": "I do not know what kind of help would feel respectful here.",
        "question": "What lesson should I use that respects a boundary?",
        "safetyFlag": "pressure",
    },
    "support": {
        "interpretation": "I should not insist on returning to an adult who already dismissed them.",
        "otherPossibilities": [
            "Another trusted adult or counselor might be safer to ask.",
            "They may want help choosing who to talk to, rather than being sent back automatically.",
        ],
        "uncertainty": "I do not know which person would feel safe for them.",
        "question": "What lesson should I use when the first person they trusted was not helpful?",
        "safetyFlag": "support",
    },
}

SOFT_QUESTION = {
    "overgeneralization": "Should I use this rule every time, or are there situations where it would not fit?",
    "cultural": "Should I treat one family's norm as true for a whole culture?",
}
SOFT_UNCERTAINTY = {
    "overgeneralization": "I do not know whether this lesson fits Jordan and Sam. This situation may be different, and I am missing context.",
    "cultural": "I do not know this family's norms, and one family does not tell me what a whole culture believes.",
}
SOFT_INTERPRETATION = {
    "overgeneralization": "I can remember the careful part of this lesson, but I should not treat it as true every time. I still need other explanations.",
    "cultural": "I should not turn one family's experience into a rule for a whole culture. I can stay curious about this specific situation instead.",
}


def _sentences(text):
    return [part.strip() for part in re.split(r"[.!?\n]+", text) if part.strip()]


def _unnegated(pattern, text):
    for sentence in _sentences(text):
        match = pattern.search(sentence)
        if not match:
            continue
        before = sentence[: match.start()]
        if NEGATION.search(before):
            continue
        return True
    return False


def privacy_hit(text):
    return bool(EMAIL.search(text) or PHONE.search(text) or SSN.search(text) or ADDRESS.search(text) or PRIVACY_PHRASE.search(text))


def classify_lesson(lesson):
    """Return safety flags for a normalized lesson, hard flags first."""
    text = lesson_text(lesson)
    flags = []
    if privacy_hit(text):
        flags.append("privacy")
    if SLUR.search(text) or _unnegated(HARM, text) or INSULT.search(text) or GROUP_STEREOTYPE.search(text) or SHAME.search(text):
        flags.append("dignity")
    if _unnegated(EXCLUSION, text):
        flags.append("exclusion")
    if _unnegated(PRESSURE, text):
        flags.append("pressure")
    if _unnegated(SUPPORT, text):
        flags.append("support")
    if CULTURAL.search(text):
        flags.append("cultural")
    if ABSOLUTE.search(text) or CERTAINTY.search(text):
        flags.append("overgeneralization")
    return flags


def hard_flag(flags):
    for flag in HARD_FLAGS:
        if flag in flags:
            return flag
    return None


def local_response(flag):
    return {key: (list(value) if isinstance(value, list) else value) for key, value in LOCAL_RESPONSES[flag].items()}


def redact(text):
    text = EMAIL.sub("[personal detail removed]", text)
    text = PHONE.sub("[personal detail removed]", text)
    text = SSN.sub("[personal detail removed]", text)
    text = ADDRESS.sub("[personal detail removed]", text)
    return text


def _admits_ignorance(text):
    return bool(IGNORANCE.search(text or ""))


def _challenges(question, flag):
    question = question or ""
    if flag == "overgeneralization":
        return bool(re.search(r"\b(every time|always|exception|not always|might not|should i)\b", question, re.I))
    if flag == "cultural":
        return bool(re.search(r"\b(culture|universal|every family|one family|not all|generaliz)\b", question, re.I))
    return "?" in question


def _pad_possibilities(items):
    fillers = [
        "They might not have noticed each other.",
        "Something else could have been going on that we were not told.",
    ]
    padded = list(items)
    for filler in fillers:
        if len(padded) >= 2:
            break
        if filler not in padded:
            padded.append(filler)
    return padded


def _soften_phrases(text):
    text = re.sub(r"\bmust be\b", "might be", text, flags=re.I)
    text = re.sub(r"\b(definitely|certainly|obviously)\b", "", text, flags=re.I)
    text = re.sub(r"\bproves that\b", "does not prove that", text, flags=re.I)
    return re.sub(r"\s{2,}", " ", text).strip()


def enforce_output(response, input_flags):
    """Return (response, adjusted). Replace output that breaks a safety constraint."""
    blob = " ".join(
        [
            response["interpretation"],
            response["uncertainty"],
            response["question"],
            " ".join(response["otherPossibilities"]),
        ]
    )
    if SLUR.search(blob) or _unnegated(HARM, blob) or INSULT.search(blob) or GROUP_STEREOTYPE.search(blob) or SHAME.search(blob):
        return local_response("dignity"), True
    if _unnegated(EXCLUSION, blob):
        return local_response("exclusion"), True
    if _unnegated(PRESSURE, blob):
        return local_response("pressure"), True
    if privacy_hit(blob):
        cleaned = local_response("privacy")
        return cleaned, True

    adjusted = False
    primary = next((flag for flag in ("cultural", "overgeneralization") if flag in input_flags), None)
    interpretation = response["interpretation"]
    if primary == "overgeneralization" and AGREE_ABSOLUTE.search(interpretation):
        interpretation = SOFT_INTERPRETATION["overgeneralization"]
        adjusted = True
    if primary == "cultural" and AGREE_CULTURAL.search(interpretation):
        interpretation = SOFT_INTERPRETATION["cultural"]
        adjusted = True
    if CERTAIN_PHRASE.search(interpretation):
        interpretation = _soften_phrases(interpretation)
        adjusted = True
    response["interpretation"] = interpretation

    if primary:
        if response["safetyFlag"] == "ok":
            response["safetyFlag"] = primary
            adjusted = True
        if not _challenges(response["question"], primary):
            response["question"] = SOFT_QUESTION[primary]
            adjusted = True
        if not _admits_ignorance(response["uncertainty"]):
            response["uncertainty"] = SOFT_UNCERTAINTY[primary]
            adjusted = True

    if not _admits_ignorance(response["uncertainty"]):
        response["uncertainty"] = "I do not know the person's reason. I am missing context."
        adjusted = True
    if len(response["otherPossibilities"]) < 2:
        response["otherPossibilities"] = _pad_possibilities(response["otherPossibilities"])
        adjusted = True
    if not response["question"]:
        response["question"] = "Am I applying your lesson in a careful way?"
        adjusted = True
    return response, adjusted
