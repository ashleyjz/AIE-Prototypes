# Tomo — teachable empathy companion

Full-app research prototype that puts five learning surfaces in one place, and makes the effect of teaching visible: lesson memory, safety constraints, cultural scripts, a growing training file, and the companion's appearance.

This is separate from the earlier one-scenario demo in `../ai_empathy_demo`.

## Features

1. **Home / Tamagotchi** — create an avatar and a companion. Teaching grows life stages and unlocks body features (eyes, ears, heart, scarf, patch). Turn a lesson off and the look changes back.
2. **Teach & Reflect** — the companion presents a dilemma, asks follow-ups, drafts a lesson, then applies it to a new situation for you to approve or correct.
3. **Play** — branching stories and mini-games. Choices are never labelled right/wrong; the companion observes and can keep what it noticed as lessons.
4. **World** — the companion meets other characters (and other profiles' companions). Misreads can be interrupted; your intervention becomes a lesson and the scene replays.
5. **Journal** — daily reflective prompts for the user. Past days only appear once written. No empathy score; this is the user's journal, not Pip's lesson editor.
6. **Inside** — lesson memory editor plus a live view of what teaching changed: changelog, the exact prompt the model reads, fixed safety constraints, cultural scripts, and the JSONL training file (downloadable).
7. **Test bench** — compare with/without lessons, or dry-run a lesson (including eval cases) without saving anything.

## Run

```bash
cd tomo_companion
cp .env.example .env   # add GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY
python3 server.py
```

Open http://127.0.0.1:8770/

Without a model key, onboarding, stories, mini-games, journal edits, and safety dry-runs still work. Teach replies, world steps, and bench runs need a key.

```bash
python3 -m unittest tests.test_tomo
```

## What teaching actually changes

Weights do not update in this prototype. Teaching changes:

| Surface | What happens |
| --- | --- |
| Lesson memory | Active lessons are injected into the model prompt before every reply |
| Safety constraints | Fixed server rules; block or rescope before save; strip scores/shame from output |
| Cultural scripts | Kept in their own prompt section, scoped to one person/family |
| Training file | One JSONL line per lesson, correction, revision, approval, or retraction |
| Appearance | Stage + features recomputed from active lessons every time |

Profiles and training files live under `data/` on this machine only.

## Deploy

This app is a long-running Python process with a writable `data/` folder. **Vercel is a poor fit** (serverless + read-only filesystem). Prefer:

### Render / Railway / Fly.io

1. Connect the GitHub repo.
2. Root directory: `tomo_companion`
3. Start command: `python3 server.py` (or the included `Procfile`)
4. Set env vars from `.env.example` (`LLM_PROVIDER`, API key, `LLM_MODEL`)
5. Set `HOST=0.0.0.0` and use the platform `PORT` if provided
6. Optional: attach a persistent disk mounted at `data/` so profiles survive restarts

`server.py` already reads `HOST` and `PORT` from the environment.

### If you still want Vercel

You would need to rewrite the API as serverless functions and move profile storage to a database. The current `server.py` will not deploy as-is.
