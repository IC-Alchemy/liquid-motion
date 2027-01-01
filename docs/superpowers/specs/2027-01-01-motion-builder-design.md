# Liquid Studio: a motion graphics builder

## Intent
Anyone can make a launch or promo film as good as `examples/swarmory` in a browser, without code. Films are mostly for the owner's own products (our reading, not confirmed).

**Goals**: pick shots, edit words, colours and icons, hear and see the result at once, download an MP4 with sound. An AI can draft a whole film from a description, as an ordinary editable film.
**Non-goals**: a general keyframe editor, multi-user accounts, server-side rendering.
**Failure would be**: films that look like slideshows; picture and sound out of step; text that overflows; lost work.

## Approaches
1. Arrange by hand only: predictable and free, but the user composes.
2. AI only: fast, but costs per draft and is hard to correct.
3. **Both, editor first (chosen)**: the AI writes the same film document the editor edits.

## Design
**Film document.** Plain JSON: title, tempo, mood, palette, font, formats, logo, custom icons, and a list of shots `{ id, type, beats, props }`. `normalize()` turns any input into a valid film: unknown things are dropped, missing things get defaults, numbers and lengths are clamped. Editor, server, AI and exported projects all use it.

**Shots.** Rebuilt from Swarmory: One drop, Typed prompt, Burst, Conversation, Freeze, Phone, Icons on the beat, Big facts, Logo. New: Big words, Count up. Each is staged for wide and for stacked formats, and fits any text by wrapping and scaling.

**Flow.** At every boundary the whole picture is one drop in the middle, camera at home. A shot gathers into it and the next grows out of it, so any order flows. Shots marked as hits (Burst, Logo) get half a beat of silence before them, and a flash, a ripple and a boom on the downbeat.

**Timing.** Lengths are whole beats. Every event is given in beats, and picture and sound read the same list, so they cannot drift apart.

**Sound.** A JavaScript port of `audio/liquid_audio.py` and an arranger with four moods. It runs in a worker, so a change is heard in seconds with no Python.

**Studio.** Gallery of finished films to start from; then preview in the middle, strip of shots below, the selected shot's settings on the right.

**Saving.** JSON files in a data folder. Hosted: one password (`LIQUID_PASSWORD`; generated and logged when unset). Local: this computer only, no password. Two tabs editing one film get a conflict, not silent loss.

**Export.** In the browser with WebCodecs: H.264 and AAC in MP4 (Opus where the browser has no AAC, and the user is told). Or a zip of a project that `liquid build` renders and that can be edited by hand.

**AI.** `ANTHROPIC_API_KEY` on the server turns it on. Structured output, then `normalize()`.

## Limits, stated to the user
One-off moments such as Swarmory's custom phone app need code. The phone shot shows a screenshot instead.

## Check
Rebuild Swarmory as a template and compare contact sheets with the original.
