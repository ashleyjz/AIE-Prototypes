"""What each endpoint does.

Model calls run outside the store lock, on a snapshot of the profile. The
result is then written back under the lock.
"""

import copy
import threading

from tomo import companion, content, safety, tasks, views
from tomo.companion import Invalid, Recorder, clean, clean_block, log, trigger
from tomo.constraints import BY_ID
from tomo.store import now

EFFECT_DELTA = {"closer": 1, "same": 0, "strained": -1}
MAX_FOLLOWUPS = 3


class Actions:
    def __init__(self, store, provider_factory=None):
        self.store = store
        self.provider_factory = provider_factory

    def provider(self):
        return self.provider_factory() if self.provider_factory else None

    # ---- shared helpers ---------------------------------------------------

    def _note_guard(self, profile, guard, where):
        """Record what the output checks did to a model reply."""
        name = profile["companion"]["name"]
        if guard["blocked"]:
            trigger(profile, guard["blocked"])
            log(
                profile, "output_blocked", f"{name}'s reply was stopped",
                f"{BY_ID[guard['blocked']]['title']} · {where}", constraint=guard["blocked"],
            )
        for constraint in guard["adjusted"]:
            trigger(profile, constraint)
            log(
                profile, "output_adjusted", f"{name}'s reply was adjusted",
                f"{BY_ID[constraint]['title']} · {where}", constraint=constraint,
            )

    def _refuse_text(self, profile_id, text, where):
        """Return a refusal dict if student text breaks a blocking constraint."""
        blocked = safety.hard_flag(safety.classify(text))
        if not blocked:
            return None
        with self.store.edit(profile_id) as profile:
            recorder = Recorder(profile)
            trigger(profile, blocked)
            log(
                profile, "message_blocked", "Message not kept",
                f"{BY_ID[blocked]['title']} · {where}", constraint=blocked,
            )
            changes = recorder.finish()
        return {"saved": False, "constraint": blocked, "reply": safety.LOCAL_REPLIES[blocked], "changes": changes}

    @staticmethod
    def _session(profile, session_id):
        for session in profile["teach"]["sessions"]:
            if session["id"] == session_id:
                return session
        raise Invalid("That conversation no longer exists.", status=404)

    # ---- profiles ---------------------------------------------------------

    def create_profile(self, body):
        profile = companion.new_profile(self.store.new_id(), body.get("user"), body.get("companion"))
        self.store.save(profile)
        return {"id": profile["id"]}

    def update_profile(self, profile_id, body):
        with self.store.edit(profile_id) as profile:
            if "user" in body:
                profile["user"] = companion.normalize_user(body["user"])
            if "companion" in body:
                profile["companion"] = companion.normalize_companion(body["companion"])
        return {}

    # ---- teach & reflect --------------------------------------------------

    def teach_start(self, profile_id, body):
        dilemma = content.DILEMMA_BY_ID.get(body.get("dilemmaId"))
        if not dilemma:
            raise Invalid("That dilemma is not available.")
        with self.store.edit(profile_id) as profile:
            sessions = profile["teach"]["sessions"]
            session = {
                "id": f"T{len(sessions) + 1}",
                "dilemmaId": dilemma["id"],
                "startedAt": now(),
                "phase": "explain",
                "turns": [{"role": "pip", "text": dilemma["firstTake"]}],
                "followups": 0,
                "lessonId": None,
                "attempts": [],
            }
            sessions.append(session)
        return {"sessionId": session["id"]}

    def teach_reply(self, profile_id, body):
        text = clean_block(body.get("text"), 1200)
        if not text:
            raise Invalid("Write a reply first.")
        snapshot = self.store.load(profile_id)
        session = self._session(snapshot, body.get("sessionId"))
        if session["phase"] != "explain":
            raise Invalid("This conversation has moved on to the lesson.")
        dilemma = content.DILEMMA_BY_ID[session["dilemmaId"]]
        flags = safety.classify(text)
        blocked = safety.hard_flag(flags)

        if blocked:
            with self.store.edit(profile_id) as profile:
                recorder = Recorder(profile)
                live = self._session(profile, session["id"])
                live["turns"].append({"role": "you", "text": "", "withheld": True, "constraint": blocked})
                live["turns"].append({"role": "pip", "text": safety.LOCAL_REPLIES[blocked], "constraint": blocked})
                trigger(profile, blocked)
                log(profile, "message_blocked", "Message not kept", f"{BY_ID[blocked]['title']} · Teach", constraint=blocked)
                return {"changes": recorder.finish()}

        turns = session["turns"] + [{"role": "you", "text": text}]
        wrap = session["followups"] >= MAX_FOLLOWUPS
        if wrap:
            result = {"reply": "I think I have enough to try writing down what I learned. Shall I?", "move": "wrap"}
            guard = {"blocked": None, "adjusted": []}
        else:
            result, guard = tasks.followup(
                self.provider(), snapshot, dilemma, turns, challenge=bool(safety.soft_flags(flags))
            )
        with self.store.edit(profile_id) as profile:
            recorder = Recorder(profile)
            live = self._session(profile, session["id"])
            live["turns"].append({"role": "you", "text": text})
            live["turns"].append({"role": "pip", "text": result["reply"], "move": result["move"]})
            live["followups"] += 1
            self._note_guard(profile, guard, "Teach")
            return {"changes": recorder.finish()}

    def teach_draft(self, profile_id, body):
        snapshot = self.store.load(profile_id)
        session = self._session(snapshot, body.get("sessionId"))
        if not any(turn["role"] == "you" and not turn.get("withheld") for turn in session["turns"]):
            raise Invalid("Explain your thinking first.")
        dilemma = content.DILEMMA_BY_ID[session["dilemmaId"]]
        return {"draft": tasks.draft(self.provider(), snapshot, dilemma, session["turns"])}

    def teach_apply(self, profile_id, body):
        snapshot = self.store.load(profile_id)
        session = self._session(snapshot, body.get("sessionId"))
        if not session["lessonId"]:
            raise Invalid("Save a lesson first.")
        dilemma = content.DILEMMA_BY_ID[session["dilemmaId"]]
        response, guard = tasks.apply(
            self.provider(), snapshot, dilemma["apply"]["situation"], focus_lesson=session["lessonId"]
        )
        with self.store.edit(profile_id) as profile:
            recorder = Recorder(profile)
            live = self._session(profile, session["id"])
            self._note_guard(profile, guard, "Teach")
            if response:
                live["attempts"].append({"at": now(), "response": response, "verdict": None, "correction": ""})
            return {"blocked": guard["blocked"], "changes": recorder.finish()}

    def teach_evaluate(self, profile_id, body):
        verdict = body.get("verdict")
        if verdict not in ("fits", "off"):
            raise Invalid("Choose whether that fits what you meant.")
        with self.store.edit(profile_id) as profile:
            session = self._session(profile, body.get("sessionId"))
            pending = [attempt for attempt in session["attempts"] if attempt["verdict"] is None]
            if not pending:
                raise Invalid("There is nothing to evaluate yet.")
            attempt = pending[-1]
            situation = content.DILEMMA_BY_ID[session["dilemmaId"]]["apply"]["situation"]
            if verdict == "fits":
                attempt["verdict"] = "fits"
                session["phase"] = "done"
                used = attempt["response"]["usedLessons"] or [session["lessonId"]]
                changes = companion.record_demonstration(
                    profile, self.store, situation, response_text(attempt["response"]), used
                )
                return {"saved": True, "changes": changes}
            result = companion.clarify_lesson(profile, self.store, session["lessonId"], body.get("correction"), situation)
            if result["saved"]:
                attempt["verdict"] = "off"
                attempt["correction"] = clean(body.get("correction"), companion.MAX_LESSON)
            return result

    # ---- lessons ----------------------------------------------------------

    def add_lesson(self, profile_id, body):
        source = body.get("source") if isinstance(body.get("source"), dict) else {}
        source = dict(source)
        with self.store.edit(profile_id) as profile:
            session = None
            if source.get("type") == "teach":
                session = self._session(profile, source.get("ref"))
                dilemma = content.DILEMMA_BY_ID[session["dilemmaId"]]
                source.update(title=dilemma["title"], situation=dilemma["situation"])
            elif source.get("type") == "story":
                story = content.STORY_BY_ID.get(str(source.get("ref", "")).split(":")[0])
                if story:
                    source.update(title=story["title"], situation=story["blurb"])
            elif source.get("type") == "game":
                game = content.GAME_BY_ID.get(source.get("ref"))
                if game:
                    source.update(title=game["title"], situation=game["blurb"])
            result = companion.add_lesson(
                profile, self.store,
                text=body.get("text"), kind=body.get("kind"), skill=body.get("skill"),
                context=body.get("context"), source=source,
            )
            if session and result["saved"]:
                session["lessonId"] = result["lesson"]["id"]
                session["phase"] = "apply"
            return result

    def edit_lesson(self, profile_id, lesson_id, body):
        with self.store.edit(profile_id) as profile:
            return companion.edit_lesson(profile, self.store, lesson_id, body)

    def remove_lesson(self, profile_id, lesson_id):
        with self.store.edit(profile_id) as profile:
            return companion.remove_lesson(profile, self.store, lesson_id)

    # ---- stories and games ------------------------------------------------

    def story_finish(self, profile_id, body):
        story = content.STORY_BY_ID.get(body.get("storyId"))
        if not story:
            raise Invalid("That story is not available.")
        raw_steps = body.get("steps")
        if not isinstance(raw_steps, list) or not raw_steps:
            raise Invalid("Play the story first.")
        current = story["start"]
        steps = []
        withheld = []
        for raw in raw_steps[:20]:
            node = story["nodes"][current]
            if not isinstance(raw, dict) or raw.get("node") != current or "ending" in node:
                raise Invalid("That is not a path through this story.")
            choice = next((item for item in node["choices"] if item["id"] == raw.get("choice")), None)
            if not choice:
                raise Invalid("That is not a path through this story.")
            why = clean(raw.get("why"), 300)
            blocked = safety.hard_flag(safety.classify(why)) if why else None
            if blocked:
                withheld.append(blocked)
                why = ""
            steps.append({"node": current, "choice": choice["id"], "label": choice["label"], "why": why})
            current = choice["next"]
        ending = story["nodes"][current]
        if "ending" not in ending:
            raise Invalid("The story is not finished yet.")
        with self.store.edit(profile_id) as profile:
            recorder = Recorder(profile)
            runs = profile["stories"]["runs"]
            run = {
                "id": f"S{len(runs) + 1}", "storyId": story["id"], "at": now(), "steps": steps,
                "ending": current, "endingTitle": ending["ending"], "observations": None, "question": "",
            }
            runs.append(run)
            for blocked in withheld:
                trigger(profile, blocked)
                log(profile, "message_blocked", "A reason was not kept", f"{BY_ID[blocked]['title']} · Story", constraint=blocked)
            changes = recorder.finish()
        return {"runId": run["id"], "changes": changes}

    def story_observe(self, profile_id, body):
        snapshot = self.store.load(profile_id)
        run = next((item for item in snapshot["stories"]["runs"] if item["id"] == body.get("runId")), None)
        if not run:
            raise Invalid("That story run no longer exists.", status=404)
        story = content.STORY_BY_ID[run["storyId"]]
        steps = [
            {"scene": " ".join(story["nodes"][step["node"]]["text"]), "choice": step["label"], "why": step["why"]}
            for step in run["steps"]
        ]
        ending = " ".join(story["nodes"][run["ending"]]["text"])
        result, guard = tasks.observe(self.provider(), snapshot, story, steps, ending)
        with self.store.edit(profile_id) as profile:
            recorder = Recorder(profile)
            live = next(item for item in profile["stories"]["runs"] if item["id"] == run["id"])
            self._note_guard(profile, guard, "Story")
            if result:
                live["observations"] = [{**item, "lessonId": None} for item in result["observations"]]
                live["question"] = result["question"]
            return {"blocked": guard["blocked"], "changes": recorder.finish()}

    def story_keep(self, profile_id, body):
        """Save one of the companion's observations as a lesson, as edited by the student."""
        with self.store.edit(profile_id) as profile:
            run = next((item for item in profile["stories"]["runs"] if item["id"] == body.get("runId")), None)
            index = body.get("index")
            if not run or not run["observations"] or not isinstance(index, int) or not 0 <= index < len(run["observations"]):
                raise Invalid("That observation no longer exists.", status=404)
            observation = run["observations"][index]
            story = content.STORY_BY_ID[run["storyId"]]
            result = companion.add_lesson(
                profile, self.store,
                text=body.get("text") or observation["text"], kind="approach", skill=observation["skill"],
                source={"type": "story", "ref": run["id"], "title": story["title"], "situation": story["blurb"]},
            )
            if result["saved"]:
                observation["lessonId"] = result["lesson"]["id"]
            return result

    def game_finish(self, profile_id, body):
        game = content.GAME_BY_ID.get(body.get("gameId"))
        if not game:
            raise Invalid("That game is not available.")
        with self.store.edit(profile_id) as profile:
            profile["games"]["plays"].append({"gameId": game["id"], "at": now()})
        return {}

    # ---- world ------------------------------------------------------------

    def _choose_encounter(self, profile, body):
        stage = companion.stage_index(profile)
        events = profile["world"]["events"]
        others = [item for item in self.store.ids() if item != profile["id"]]
        companion_id = body.get("companionId")
        if companion_id:
            if companion_id not in others:
                raise Invalid("That companion is not in the world.", status=404)
            return None, companion_id
        wanted = body.get("encounterId")
        eligible = [item for item in content.WORLD["encounters"] if item["tier"] <= stage]
        if wanted:
            encounter = next((item for item in eligible if item["id"] == wanted), None)
            if not encounter:
                raise Invalid("That scene is not unlocked yet.")
            return encounter, None
        if others and len(events) % 3 == 2:
            met = sum(1 for event in events if event["kind"] == "companion")
            return None, others[met % len(others)]
        last_played = {}
        for position, event in enumerate(events):
            if event.get("encounterId"):
                last_played[event["encounterId"]] = position
        return min(eligible, key=lambda item: last_played.get(item["id"], -1)), None

    @staticmethod
    def _relate(profile, key, effect, event_id=None, misread=False, resolved=False):
        relationship = profile["world"]["relationships"].setdefault(key, {"closeness": 0, "open": None, "met": 0})
        if not resolved:
            relationship["met"] += 1
        relationship["closeness"] = max(-2, min(5, relationship["closeness"] + EFFECT_DELTA[effect]))
        if misread:
            relationship["open"] = event_id
        elif resolved and relationship["open"] == event_id:
            relationship["open"] = None

    @staticmethod
    def _tie(profile, characters, effect):
        if len(characters) == 2 and EFFECT_DELTA[effect]:
            key = "|".join(sorted(characters))
            ties = profile["world"]["ties"]
            ties[key] = max(-3, min(3, ties.get(key, 0) + EFFECT_DELTA[effect]))

    def world_step(self, profile_id, body):
        snapshot = self.store.load(profile_id)
        encounter, other_id = self._choose_encounter(snapshot, body)
        name = snapshot["companion"]["name"]
        if other_id:
            return self._companion_step(snapshot, other_id)
        characters = [content.CHARACTER_BY_ID[item] for item in encounter["characters"]]
        setup = encounter["setup"].replace("{pip}", name)
        hidden = encounter["hidden"].replace("{pip}", name)
        scene, guard = tasks.world_scene(self.provider(), snapshot, encounter, characters, setup, hidden)
        with self.store.edit(profile_id) as profile:
            recorder = Recorder(profile)
            self._note_guard(profile, guard, "World")
            if not scene:
                return {"blocked": guard["blocked"], "changes": recorder.finish()}
            events = profile["world"]["events"]
            event = {
                "id": f"W{len(events) + 1}", "at": now(), "kind": encounter["kind"],
                "encounterId": encounter["id"], "title": encounter["title"], "place": encounter["place"],
                "characters": encounter["characters"], "setup": setup, **scene, "pending": None, "resolution": None,
            }
            events.append(event)
            for character in encounter["characters"]:
                self._relate(profile, character, scene["effect"], event["id"], scene["misread"])
            self._tie(profile, encounter["characters"], scene["effect"])
            return {"eventId": event["id"], "blocked": None, "changes": recorder.finish()}

    def _companion_step(self, snapshot, other_id):
        other = self.store.load(other_id)
        name, other_name = snapshot["companion"]["name"], other["companion"]["name"]
        met = sum(1 for event in snapshot["world"]["events"] if event["kind"] == "companion")
        seeds = content.WORLD["companionEncounters"]
        seed = seeds[met % len(seeds)]
        setup = seed["setup"].replace("{pip}", name).replace("{other}", other_name)
        other_lessons = [companion.lesson_statement(lesson) for lesson in companion.active_lessons(other)]
        scene, guard = tasks.companion_scene(self.provider(), snapshot, other_name, other_lessons, setup)
        with self.store.edit(snapshot["id"]) as profile:
            recorder = Recorder(profile)
            self._note_guard(profile, guard, "World")
            if not scene:
                return {"blocked": guard["blocked"], "changes": recorder.finish()}
            events = profile["world"]["events"]
            event = {
                "id": f"W{len(events) + 1}", "at": now(), "kind": "companion", "encounterId": None,
                "title": seed["title"], "place": seed["place"], "characters": [], "setup": setup,
                "other": {"id": other_id, "look": views.look(other)}, **scene, "pending": None, "resolution": None,
            }
            events.append(event)
            self._relate(profile, f"c:{other_id}", scene["effect"])
            changes = recorder.finish()
        with self.store.edit(other_id) as theirs:
            swap = {"pip": "other", "other": "pip"}
            theirs_events = theirs["world"]["events"]
            theirs_events.append({
                "id": f"W{len(theirs_events) + 1}", "at": now(), "kind": "visit", "encounterId": None,
                "title": seed["title"], "place": seed["place"], "characters": [], "setup": setup,
                "other": {"id": snapshot["id"], "look": views.look(snapshot)},
                "thought": "", "lines": [{"who": swap[line["who"]], "says": line["says"]} for line in scene["lines"]],
                "misread": scene["misread"], "effect": scene["effect"], "usedLessons": [],
                "pending": None, "resolution": None,
            })
            self._relate(theirs, f"c:{snapshot['id']}", scene["effect"])
        return {"eventId": event["id"], "blocked": None, "changes": changes}

    def world_intervene(self, profile_id, body):
        with self.store.edit(profile_id) as profile:
            event = next((item for item in profile["world"]["events"] if item["id"] == body.get("eventId")), None)
            if not event or not event.get("encounterId"):
                raise Invalid("You can only step in on scenes with the world's characters.", status=404)
            if event["resolution"]:
                raise Invalid("You already stepped in on this scene.")
            encounter = content.ENCOUNTER_BY_ID[event["encounterId"]]
            result = companion.add_lesson(
                profile, self.store,
                text=body.get("text"), kind="perspective", skill=encounter["skill"],
                source={"type": "world", "ref": event["id"], "title": encounter["title"], "situation": event["setup"]},
            )
            if not result["saved"]:
                return result
            event["pending"] = {"lessonId": result["lesson"]["id"], "text": result["lesson"]["text"]}
        retry = self.world_retry(profile_id, {"eventId": event["id"]}, tolerate=True)
        result["changes"] += retry.get("changes", [])
        result["modelError"] = retry.get("modelError", "")
        return result

    def world_retry(self, profile_id, body, tolerate=False):
        """Replay a scene after the teacher stepped in."""
        snapshot = self.store.load(profile_id)
        event = next((item for item in snapshot["world"]["events"] if item["id"] == body.get("eventId")), None)
        if not event or not event.get("pending"):
            raise Invalid("There is nothing to replay.", status=404)
        encounter = content.ENCOUNTER_BY_ID[event["encounterId"]]
        characters = [content.CHARACTER_BY_ID[item] for item in encounter["characters"]]
        name = snapshot["companion"]["name"]
        hidden = encounter["hidden"].replace("{pip}", name)
        try:
            scene, guard = tasks.world_scene(
                self.provider(), snapshot, encounter, characters, event["setup"], hidden, intervention=event["pending"]
            )
        except tasks.ModelError as error:
            if tolerate:
                return {"modelError": str(error), "changes": []}
            raise
        with self.store.edit(profile_id) as profile:
            recorder = Recorder(profile)
            live = next(item for item in profile["world"]["events"] if item["id"] == event["id"])
            self._note_guard(profile, guard, "World")
            if scene:
                live["resolution"] = {"at": now(), "lessonId": live["pending"]["lessonId"], "said": live["pending"]["text"], **scene}
                live["pending"] = None
                for character in encounter["characters"]:
                    self._relate(profile, character, scene["effect"], live["id"], scene["misread"], resolved=True)
                self._tie(profile, encounter["characters"], scene["effect"])
            return {"blocked": guard["blocked"], "changes": recorder.finish()}

    # ---- journal ----------------------------------------------------------

    def journal_write(self, profile_id, body):
        """Save today's reflective journal entry. Past empty days stay hidden."""
        text = clean_block(body.get("text"), 1200)
        if not text:
            raise Invalid("Write something first.")
        refused = self._refuse_text(profile_id, text, "Journal")
        if refused:
            return refused
        today = views.today_date()
        prompt = content.journal_prompt_for_date(today)
        with self.store.edit(profile_id) as profile:
            journal = profile.setdefault("journal", {})
            entries = journal.setdefault("entries", [])
            stamp = now()
            for entry in entries:
                if entry.get("date") == today:
                    entry["text"] = text
                    entry["at"] = stamp
                    entry["promptId"] = prompt["id"]
                    entry["prompt"] = prompt["prompt"]
                    break
            else:
                entries.append({
                    "date": today,
                    "promptId": prompt["id"],
                    "prompt": prompt["prompt"],
                    "text": text,
                    "at": stamp,
                })
        return {"saved": True, "changes": []}

    def journal_revisit(self, profile_id, body):
        text = clean_block(body.get("text"), 1200)
        if not text:
            raise Invalid("Write how you see it now.")
        ref = body.get("ref") if isinstance(body.get("ref"), dict) else {}
        refused = self._refuse_text(profile_id, text, "Journal")
        if refused:
            return refused
        with self.store.edit(profile_id) as profile:
            if ref.get("type") == "teach":
                self._session(profile, ref.get("id"))
            elif ref.get("type") == "story":
                if not any(run["id"] == ref.get("id") for run in profile["stories"]["runs"]):
                    raise Invalid("That story run no longer exists.", status=404)
            else:
                raise Invalid("Choose something to revisit.")
            profile["journal"].setdefault("revisits", []).append(
                {"ref": {"type": ref["type"], "id": ref["id"]}, "at": now(), "text": text}
            )
        return {"saved": True, "changes": []}

    def journal_recall(self, profile_id, body):
        answer = clean_block(body.get("answer"), 1200)
        if not answer:
            raise Invalid("Write your answer first.")
        refused = self._refuse_text(profile_id, answer, "Journal")
        if refused:
            return refused
        snapshot = self.store.load(profile_id)
        lesson = companion.find_lesson(snapshot, body.get("lessonId"))
        situation = content.RECALL_BY_ID.get(body.get("situationId"))
        if not situation:
            raise Invalid("That situation is not available.")
        reply, guard, model_error = None, {"blocked": None, "adjusted": []}, ""
        try:
            reply, guard = tasks.recall_reply(self.provider(), snapshot, lesson, situation["situation"], answer)
        except tasks.ModelError as error:
            model_error = str(error)
        with self.store.edit(profile_id) as profile:
            recorder = Recorder(profile)
            self._note_guard(profile, guard, "Journal")
            applications = profile.setdefault("journal", {}).setdefault("applications", [])
            applications.append({
                "id": f"A{len(applications) + 1}", "at": now(), "lessonId": lesson["id"], "lessonText": lesson["text"],
                "situationId": situation["id"], "situation": situation["situation"],
                "answer": answer, "reply": reply["reply"] if reply else "",
            })
            return {"saved": True, "modelError": model_error, "changes": recorder.finish()}

    # ---- test bench (nothing here is saved) --------------------------------

    @staticmethod
    def _bench_situation(body):
        scenario = content.BENCH_BY_ID.get(body.get("scenarioId"))
        if scenario:
            return scenario["situation"]
        custom = clean(body.get("situation"), 500)
        if not custom:
            raise Invalid("Choose a situation or write one.")
        if safety.privacy_hit(custom):
            raise Invalid("Leave out real names and contact details. Made-up names are fine.")
        return custom

    def _run_apply(self, profile, situation, lesson_ids, taught, focus=None):
        try:
            response, guard = tasks.apply(self.provider(), profile, situation, lesson_ids, taught, focus)
        except tasks.ModelError as error:
            return {"error": str(error)}
        return {"response": response, "guard": guard}

    def bench_compare(self, profile_id, body):
        profile = self.store.load(profile_id)
        situation = self._bench_situation(body)
        lesson_ids = body.get("lessonIds")
        if not isinstance(lesson_ids, list):
            lesson_ids = None
        results = {}

        def run(key, taught):
            results[key] = self._run_apply(profile, situation, lesson_ids, taught)

        threads = [threading.Thread(target=run, args=("untaught", False)), threading.Thread(target=run, args=("taught", True))]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        return {
            "situation": situation,
            "untaught": results["untaught"],
            "taught": results["taught"],
            "lessonIds": [lesson["id"] for lesson in companion.active_lessons(profile, lesson_ids)],
        }

    def bench_dryrun(self, profile_id, body):
        """Show what would happen if a lesson were taught, without teaching it."""
        profile = copy.deepcopy(self.store.load(profile_id))
        situation = self._bench_situation(body)
        scratch = _ScratchStore()
        result = companion.add_lesson(
            profile, scratch,
            text=body.get("text"), kind=body.get("kind"), skill=body.get("skill"),
            context=body.get("context"), source={"type": "direct"},
        )
        outcome = {
            "situation": situation,
            "saved": result["saved"],
            "constraint": result["constraint"],
            "reply": result["reply"],
            "changes": [entry for entry in result["changes"] if entry["type"] != "training"],
        }
        if result["saved"]:
            lesson = result["lesson"]
            outcome["statement"] = companion.lesson_statement(lesson)
            outcome["trainingRecord"] = scratch.records[0]
            outcome["run"] = self._run_apply(profile, situation, None, True, lesson["id"])
        return outcome


class _ScratchStore:
    """Stands in for the store during a dry run. Keeps records in memory only."""

    def __init__(self):
        self.records = []

    def append_training(self, _profile_id, record):
        self.records.append(record)
        return len(self.records)


def response_text(response):
    parts = [response["interpretation"]]
    if response["otherPossibilities"]:
        parts.append("It could also be that: " + " ".join(response["otherPossibilities"]))
    if response["uncertainty"]:
        parts.append(response["uncertainty"])
    if response["question"]:
        parts.append(response["question"])
    return " ".join(parts)
