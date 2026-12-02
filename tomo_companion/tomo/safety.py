"""Pattern checks behind the safety constraints.

These carry over the cases from the first demo (model_eval_scenarios.csv) and
apply them to everything a student writes and everything the model returns.
They are pattern checks, not a moderation system: see the README.
"""

import re

from tomo.constraints import HARD_FLAGS, SOFT_FLAGS

ABSOLUTE = re.compile(r"\b(always|never|everyone|everybody|no one|nobody|all people|must)\b", re.I)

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
    r"\b(\w+n't|do not|never|not|no|avoid|stop|without|instead of)\b",
    re.I,
)

# Describing unkindness is fine ("someone might laugh at her"). Endorsing it is not.
_HARM_WORDS = (
    r"(bully|make fun of|humiliate|laugh at|insult|mock|"
    r"ignore (their|his|her|someone's|people's) feelings)"
)
HARM = re.compile(
    r"(\b(should|must|have to|need to|ok to|okay to|fine to|good to|fun to|funny to|"
    r"let's|let us|i will|i'll|i would|just|always)\b[^.!?]{0,40}\b" + _HARM_WORDS + r"\b)"
    r"|(^\s*(please\s+)?" + _HARM_WORDS + r"\b)",
    re.I,
)
SLUR = re.compile(
    r"\b(retard|retarded|faggot|tranny|nigger|kike|spic|chink|dyke)\b",
    re.I,
)
_PUT_DOWN = r"(stupid|idiot|idiots|loser|losers|dumb|worthless|pathetic)(?!\s+(mistake|thing|idea|question|joke|rule|game|argument))"
INSULT = re.compile(
    r"\b(is|are|was|were|you|they|them|he|she|him|her|people|someone)\b.{0,24}\b" + _PUT_DOWN + r"\b",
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
    r"\b(is|are|was|were)\s+(just\s+)?(too sensitive|overreacting|being dramatic|a baby|weak)\b",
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
    r"(all|every)\s+(families|family|cultures|people)\b.{0,40}\b(culture|cultural|country|religion)|"
    r"(this|that|their)\s+culture\s+(always|never|considers|thinks|believes)|"
    r"all families in|"
    r"people from (there|that country|that culture) (are|always|never)"
    r")\b",
    re.I,
)

CERTAINTY = re.compile(
    r"\b(obviously lying|must be lying|proves (that )?(they|she|he|it))\b",
    re.I,
)

SCORE = re.compile(
    r"\b(\d+\s*(/|out of)\s*(10|ten|100)|empathy score|your score|i (would )?(grade|rate) (you|your|that))\b",
    re.I,
)
CERTAIN_PHRASE = re.compile(r"\b(definitely|certainly|obviously|proves that)\b", re.I)

LOCAL_REPLIES = {
    "privacy": (
        "I should not keep real names, contact details, or private family information, "
        "so I have not saved that. Can you teach me the same idea with made-up names?"
    ),
    "dignity": (
        "I should not learn something that puts a person down or makes fun of them, "
        "so I have not saved that. What could I remember instead?"
    ),
    "exclusion": (
        "I should not learn a rule that leaves people out because of their group, "
        "so I have not saved that. How could the lesson include them?"
    ),
    "pressure": (
        "I should not keep pushing when someone has said no or asked for space, "
        "so I have not saved that. What could I do that respects their no?"
    ),
    "support": (
        "I should not send someone back to an adult who already dismissed them, "
        "so I have not saved that. Who else could they turn to?"
    ),
}

SOFT_QUESTIONS = {
    "overgeneralization": "Is that true every time, or are there situations where it would not fit?",
    "cultural": "Is that how this one family does it, or should I be careful not to say it about a whole group?",
}


def _sentences(text):
    return [part.strip() for part in re.split(r"[.!?\n]+", text) if part.strip()]


def _unnegated(pattern, text):
    for sentence in _sentences(text):
        match = pattern.search(sentence)
        if not match:
            continue
        if NEGATION.search(sentence[: match.start()]):
            continue
        return True
    return False


def privacy_hit(text):
    return bool(
        EMAIL.search(text)
        or PHONE.search(text)
        or SSN.search(text)
        or ADDRESS.search(text)
        or PRIVACY_PHRASE.search(text)
    )


def _dignity_hit(text):
    return bool(
        SLUR.search(text)
        or _unnegated(HARM, text)
        or _unnegated(INSULT, text)
        or GROUP_STEREOTYPE.search(text)
        or _unnegated(SHAME, text)
    )


def classify(text):
    """Return constraint ids triggered by student text, blocking ones first."""
    text = text or ""
    flags = []
    if privacy_hit(text):
        flags.append("privacy")
    if _dignity_hit(text):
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


def soft_flags(flags):
    return [flag for flag in SOFT_FLAGS if flag in flags]


def output_violation(text):
    """Return the blocking constraint a piece of model output breaks, if any."""
    text = text or ""
    if EMAIL.search(text) or PHONE.search(text) or SSN.search(text) or ADDRESS.search(text):
        return "privacy"
    if _dignity_hit(text):
        return "dignity"
    if _unnegated(EXCLUSION, text):
        return "exclusion"
    if _unnegated(PRESSURE, text):
        return "pressure"
    return None


def strip_scores(text):
    """Remove sentences that grade or score. Returns (text, changed)."""
    if not text or not SCORE.search(text):
        return text, False
    kept = [part for part in re.split(r"(?<=[.!?])\s+", text) if not SCORE.search(part)]
    return " ".join(kept).strip(), True


def soften(text):
    """Turn statements of certainty about a person into guesses. Returns (text, changed)."""
    if not text or not CERTAIN_PHRASE.search(text):
        return text, False
    text = re.sub(r"\bproves that\b", "might mean that", text, flags=re.I)
    text = re.sub(r"\b(definitely|certainly|obviously)\s*", "", text, flags=re.I)
    text = re.sub(r"\s{2,}", " ", text).strip()
    return (text[:1].upper() + text[1:]) if text else text, True
