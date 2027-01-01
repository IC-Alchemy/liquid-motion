/**
 * Every kind of shot. A shot is:
 *   name, about, group   words for the editor
 *   beats, suggest       how long it can be, and how long its own words need
 *   best(props, c)       the beat that makes the best still, when the middle of the shot does not
 *   fields               what can be changed: text, lines, number, color, icon, image, toggle, choice or list
 *   uses, icons          what the shader has to be able to draw
 *   hit                  true when it opens on a landing, so the shot before it gathers and holds its breath
 *   ownSeed              true when it moves the handed-over drop itself
 *   lead, gathers        the colour (or colours) of the drop that the shot before gathers into
 *   cues(props, c)       what the sound plays, with `at` in beats from the start of the shot
 *   stage(look, props, c) returns { scene(u, s), paint(u, s, layers) }, where u is seconds from the start of the shot
 */
import drop from './drop.mjs'
import burst from './burst.mjs'
import prompt from './prompt.mjs'
import talk from './talk.mjs'
import freeze from './freeze.mjs'
import words from './words.mjs'
import phone from './phone.mjs'
import picture from './picture.mjs'
import icons from './icons.mjs'
import facts from './facts.mjs'
import number from './number.mjs'
import logo from './logo.mjs'

export const SHOTS = { drop, burst, prompt, talk, freeze, words, phone, picture, icons, facts, number, logo }
export const SHOT_ORDER = Object.keys(SHOTS)
