# Liquid Studio Implementation Plan

> **For agentic workers:** the lead builds tasks 1, 2, 5, 6, 7 in session; tasks 3, 4, 8 go to subagents.

**Goal:** A browser builder that makes Swarmory-quality films from editable shots.
**Architecture:** A film is JSON. `src/kit` turns it into a picture (the existing engine) and a cue list; `src/sound` turns the cue list into audio; `studio/` edits it; `cli/studio.mjs` serves and stores it.
**Tech Stack:** Plain ES modules, no build step. Node 22. WebGL2, WebCodecs, Web Workers. One dependency: `@anthropic-ai/sdk`, loaded only when drafting.
**Spec:** docs/superpowers/specs/2027-01-01-motion-builder-design.md

## Global constraints
- Match the repo's style: ES modules, no semicolons, single quotes, short doc comments in plain English.
- `src/kit` and `src/sound` import in Node as well as the browser: no DOM at module level.
- Existing commands and films keep working. `npm test` stays green.
- Everything that shapes a frame is a pure function of time.

## Review focus
1. Very long, empty, emoji or multi-line text in any field: fits, never throws.
2. Any order of shots, including one shot, the same shot twice, and Logo first: no jump, no throw.
3. Two tabs saving the same film: the second gets 409 and keeps its work.
4. Path tricks, oversized uploads, wrong types and cross-site requests to the server: refused.
5. Browser without AAC, H.264 or WebGL2: says so in plain words.

## Tasks
### 1. Kit core: `src/kit/{doc,compose,stagecraft,icons,index}.mjs`, runtime `setFilm` and `resize`
Produces `normalize(any) -> film`, `timeline(film) -> { fps, duration, beat, shots: [{ id, type, start, dur, beats, … }], cues }`, `filmFrom(film, { asset }) -> defineFilm(...)`. Tests: `test/kit.test.mjs`.
### 2. Shots: `src/kit/shots/*.mjs` and `templates.mjs`
Every shot, every format, extreme text. Contact sheets reviewed by eye.
### 3. Synth: `src/sound/synth.mjs`
JavaScript port of `audio/liquid_audio.py` (same function names in camelCase), plus `wav()`. Tests: `test/synth.test.mjs`.
### 4. Server: `cli/studio.mjs`, `cli/store.mjs`, `cli/auth.mjs`
API below. Tests: `test/studio.test.mjs`.
### 5. Arranger: `src/sound/arrange.mjs`, `src/sound/worker.mjs`
`arrange(timeline, mood) -> { left, right, rate }`.
### 6. Studio page: `studio/`
### 7. AI draft: `cli/draft.mjs`
### 8. Export: `studio/mp4.mjs`, `studio/zip.mjs`, `studio/export-video.mjs`, `studio/export-project.mjs`
### 9. Docker, README, end-to-end test, whole-branch review

## Server API
| Request | Answer |
|---|---|
| `GET /api/session` | `{ authed, password, ai }`: signed in, whether one is needed, whether drafting is on |
| `POST /api/login` `{ password }` | 200 and a cookie, or 401; slows down after 5 wrong tries |
| `POST /api/logout` | 200 |
| `GET /api/films` | `[{ id, title, updated }]`, newest first |
| `POST /api/films` `{ film }` | `{ id, rev, updated }` |
| `GET /api/films/:id` | `{ id, film, rev, updated }` or 404 |
| `PUT /api/films/:id` `{ film, rev }` | `{ rev, updated }`, or 409 `{ rev, film }` when rev is old |
| `DELETE /api/films/:id` | 200 |
| `POST /api/assets` raw png, jpeg or webp up to 12 MB | `{ id }`, such as `3f…a1.png` |
| `GET /assets/:id` | the picture; needs a session |
| `POST /api/draft` `{ brief }` | the film, see task 7 |
Everything else: `/` is `studio/index.html`; `/framework/src/…`, `/framework/studio/…`, `/framework/fonts/…` are files.
