# Interface design: the sewing table

![Before and after of the title and mission screens, and the parts every screen is made of](./img/ui-plan.svg)

This document says how menus, dialogs and the play display (HUD) of Bundlebop look, move, sound and are controlled.
It belongs to the [art bible](../art-bible.md), which describes the world the player rolls through.

## Words used here

| Word | Meaning |
|---|---|
| Bundle | The ball and everything that sticks to it |
| Deliver | Ends the run early once the ball has reached the goal size |
| Miss | A run that ends below the goal size |
| Grade | S, A, B or C for a run that reached the goal |
| Crew | The characters the player can choose |
| Dash | A short burst of speed; its thread shows the charge |
| Pack | An added set of levels, characters or things |
| Test play | A run started from the level editor |
| Phone, wide | Up to 760 px wide, or more. A phone on its side is up to 480 px high; it uses the wide layout with smaller parts |

## Problem

Until version 0.10.0 the menus were dark blue panels with thin borders and small gray text.
On the title a dark layer, from 45% in the middle to 84% at the edge, covered the bright 3D town.
Three more faults follow from the same screens:

- Levels were text rows. The list did not show what a level looks like.
- The start button of a mission was below nine character cards on a phone, about two screens down.
- Arrow keys did nothing in most menus, and the button for loading music files could not be reached without a mouse or a finger.

## Goal

- Every screen is made of the parts in "The idea".
- Two presses lead from the title into the next level: "Play", then "Roll out!". Both are at least 60 px high and visible without scrolling on every supported screen, from 320 x 568 up.
- Every control is reached with touch, mouse, keyboard and gamepad.

Not part of this work: physics, the sounds and the music themselves, new modes, new or locked levels, coins, shops, accounts.

## What we studied

The rules of the art bible apply: we study principles and take nothing. No picture of another game is in this repository.

| Seen in | Principle | What we do with it |
|---|---|---|
| Rolling games: level select | The menu is a place the player can look at | Levels are pictures of the real stage, joined by a thread |
| Rolling games: play display | One big round size gauge in a corner, one clock, nothing else as large | One gauge, one clock, two icons |
| Rolling games: result | The finished ball and its size are the two largest things | The ball stays in view, the size counts up |
| Phone runners and puzzle games | One huge button at the bottom where the thumb is; small round icons for the rest | Same order on every screen |
| Phone puzzle games | The title sits on the living world without a dark layer | No dark layer over the world on the title |

## Alternatives considered

| Alternative | Why not |
|---|---|
| New colors for the dark panels only | Leaves the three faults above |
| Menus as objects in the 3D scene | Uses the drawing budget of the stage; text, focus and screen readers would have to be built by hand |
| A user interface framework | More download and a rewrite of every screen; the present HTML and its IDs are enough |
| Live 3D pictures of the levels | Eight stages at once are too heavy for a phone; photos are 100 KB together |

## The idea

The world is a toy made in a sewing workshop, so the interface is what lies on the sewing table:

| Part | What it is on the table | Used for |
|---|---|---|
| **Patch** | A piece of thick felt with a running stitch inside its edge | Buttons |
| **Sheet** | A large cream patch with a colored, scalloped cloth header | The panel of a screen or dialog |
| **Round button** | A sewing button with a rim | Back, close and other icon controls, the knob of a slider and a switch |
| **Tag** | A small woven label | Short facts: size, time, count |
| **Thread** | A dashed line | Joins the levels of a row, fills the size gauge, parts groups |
| **Stamp** | An ink stamp, slightly turned | The grade |
| **Roll** | The quilt ball rolls over the screen and pulls cloth behind it | The change from menu to play |

## Color

All colors come from the palette of the art bible. Related screens share one cloth color:
teal to choose and set, blue to play together, plum to make and collect, marigold for results.

| Name | Value | Use |
|---|---|---|
| ink | `#2b2a3d` | Text on cream, linen and marigold; outline of everything that lies on the world |
| cream | `#fff4dc` | Sheets, text on tomato, teal, blue and plum |
| linen | `#f3e2bf` | Second surface on a sheet: rows, fields, unselected cards, quiet buttons |
| tomato | `#c93820` | The one main action of a screen. No other button is tomato |
| marigold | `#f4b32e` | Selected, goal reached, cloth of results, knobs, the button that plays music or tries a level |
| teal | `#127a74` | Cloth |
| blue | `#2f6aa8` | Cloth, second actions |
| plum | `#6d3f80` | Cloth. The room behind the customizer, the collection and the pause map is its shadow, `#432352` |

Tomato, teal, blue and plum are darker here than on items, so that cream text has a contrast of at least 4.5 to 1. A unit test measures every pair.
Quiet text is ink at 78% and only on cream and linen. Letters on the world are white or a light tint with an ink outline of 2 px or more.
Letters on the world also use light tints of these colors.
Color is never the only sign: the chosen level and crew member also carry a check mark, a chosen tab is underlined, and on the pause map things are diamonds and floors are squares.

## Letters

| Role | Font | Size |
|---|---|---|
| Names, numbers, large buttons | Mochiy Pop One | 16 px and up; screen title 23 to 30 px, the name of a level in the editor from 19 px; result size 43 to 88 px. On a phone from 14 px during play and on small buttons, from 13 px under an icon |
| Sentences and small labels | M PLUS Rounded 1c, weight 700 and 800 | 14 px and up. The version number is 12 px |

Both fonts are licensed under the SIL Open Font License 1.1. The files and licenses are in `apps/web/src/fonts/`, and the credits screen names them.
They are the only parts of the interface that we did not draw.
Letters outside of Latin fall back to the system font. No text is written in capitals only, and no label sits above a title.

## Shape

- Corners: patch 18 px, sheet 28 px, small button 14 px, tag 10 px, round button full.
- Depth: no blur and no soft glow. A patch has a solid lower edge of 5 px in a darker shade of its own color. Pressed, it moves down 4 px and the edge shrinks to 1 px.
- Stitch: a dashed line 2 px wide, 5 px inside the edge. Only patches and sheet headers have it.
- Touch size: at least 48 x 48 px in menus and 44 x 44 px during play. The main action is 60 px or higher, on a phone on its side 50 px.

## Words

- A button says what happens: "Roll out!", "Play again", "Back to title".
- No technical words. The text a pack brings along is its author's. "Over the server" and "Direct between players" instead of the names of protocols.
- An error says what is wrong and what to do.

## Controls

| Input | Move | Use | Back |
|---|---|---|---|
| Keyboard | Arrow keys, Tab | Enter, Space | Escape |
| Gamepad | D-pad, left stick | A | B |

- Arrow keys and gamepad share one rule: go to the nearest control in that direction, first inside the scrolling part, then outside of it. Left and right stay in the row. After the last control comes the first one.
- A long text without controls scrolls before the focus leaves it.
- Left and right change a slider or a choice list that has the focus; up and down leave it. A number field keeps the arrow keys; the D-pad leaves it.
- Level and crew cards are separate controls: arrows move the focus, Enter or A chooses.
- Opened with keys or a gamepad, a screen puts the focus on its main action, or on its first control when it has none. Opened with touch or mouse, nothing is focused. The collection always focuses the shown item.
- Pause opened with the keyboard focuses nothing: the arrow keys turn the map until Tab goes to a button. Opened with a gamepad, Resume has the focus and the right stick turns the map.
- While a dialog is open the screen below cannot be used. Closed, the dialog gives the focus back to the button that opened it.
- Back closes a dialog, resumes from pause, goes from the results to the missions, and from every other screen to the title. In a text field the first Escape leaves the field.
- On the result screen Enter, Space, Escape, A and B do nothing while the size counts up, so a key held from play skips nothing. While the Roll covers a menu, that menu takes no input.
- The focus is a 4 px ink ring with a white ring outside of it. It is visible on every cloth color and on the world.
- Typing, picking a color and picking a file need a keyboard, a mouse or a finger. Everything else works with the gamepad alone.
- Every icon button has a name for screen readers, and switches and chosen cards report their state.

## Motion

| Moment | Motion | Time |
|---|---|---|
| Screen opens | Sheet comes up 24 px and settles; cards follow one after the other, 30 ms apart, at most 8 steps | 320 ms |
| Screen closes | Fades | 120 ms |
| Dialog opens | Pops from 92% size | 240 ms |
| Press | Patch sinks | 80 ms |
| Menu to play | The Roll covers the screen with the name and the goal of the level, waits for the level, and rolls away | 420 ms in, 420 ms out |
| Result | Size counts up, stamp lands, then sewing buttons fall after a reached goal | 900 ms, 300 ms, 2 s |
| Goal reached in play | Gauge turns marigold and hops | 400 ms |

Large parts move only by position, size and opacity.
A screen can be used from its first picture on, except for the keys on the result screen.

The Roll is used when a player starts a level from a menu: "Roll out!", "Play again", a race against a ghost, a level of the gallery, a test play.
A restart from pause and a match with others start without it. The mission clock and the ball wait until the Roll has left.
When a level does not load, the Roll leaves, the old screen is still there, and a message says why. A second press during the Roll does nothing.

With "reduce motion" set on the device everything appears in place, the camera of the title stands still, the final size shows at once, nothing falls, and the Roll is a plain cloth.

## Sounds

Screens call `game.sound.playUi` with one of its four names. A screen never chooses a sound itself, so a new sound for a name changes no screen.

| Name | When |
|---|---|
| `click` | The focus or a choice moves, a normal button |
| `confirm` | The main action, the start of a level, the grade stamp lands |
| `back` | Back, close |
| `pause` | The game stops |

## Play display (HUD)

The art bible allows no panels during play: outlined letters, outlined icons and thread. The one filled patch is "Deliver bundle".

- Top left: the size gauge, a ring of thread on an ink ring, that fills up to the goal. The size is in the middle, the goal below or beside it. Below: the pickup card, see [pickup-library.md](./pickup-library.md).
- Top middle: the clock. In the last 30 seconds it turns yellow, in the last 10 it pulses. Below: "Deliver bundle", power-ups, the ghost to race, short messages.
- Top right: sound and pause, the dash thread below (it fills while Dash is held), then the players of an online match.
- Items, points, the name of the level, restart and the switch for the touch sticks show on a wide screen only.
- Bottom: the sticks and the round map as before.

## Screens

| Screen | Cloth | Layout on a phone | On a wide screen | Main action |
|---|---|---|---|---|
| Title | none | World in full view, name on top; at the bottom "Play", then Multiplayer, Scores and Collection, then five round buttons: Dress up, Gallery, Editor, Options, Credits | Same parts on the left, the ball on the right | Play |
| Missions | teal | Picture, facts and briefing of the chosen level, cards in two columns, crew; start bar always at the bottom | Cards on the left, chosen level and crew on the right | Roll out! |
| Multiplayer | blue | Name, picture of the level, make or join a room; in a room the players and Start come first | Two columns | Make a room; in a room the host has Start |
| Pause | plum | Map of what was seen above, buttons at the bottom | Buttons in a row | Resume |
| Results | marigold, plum after a miss | Ball, size and stamp above; sheet with facts, finds and score list; action bar always at the bottom | Ball on the left, sheet on the right | Next level; Play again after a miss or without a next level; Back to editor after a test play |
| Options | teal | Sound, music, picture and controls | Same | Close, a check mark |
| Scores | marigold | Levels, then rows | Same | Close |
| Credits | teal | Text | Same | Close |
| Collection | plum | Turning item above, cards below | Side by side | none, focus on the item |
| Gallery | plum | Sheet over the full screen | Same | none |
| Level editor | plum | Map above, controls below | Side by side | none |
| Dress up (customizer) | plum | Figure above, controls below | Side by side | none; "Save and use" is at the end |

"Play" opens the missions with the next level chosen: the first one without a grade, or the first one when all have a grade.

Level pictures are photos of the stages taken in the game, 480 x 300, as WebP files in `apps/web/src/level-pictures/`.
`scripts/capture-level-pictures.mjs` takes them; a stage that changed needs a new photo.
Levels made by players and levels of new packs have no photo. They show their map from above, drawn by `level-map.ts`.

| State | What the player sees |
|---|---|
| Scores load, are empty, or there is no connection | "Loading the score list.", "No scores yet. Finish a run to be the first.", or the reason and his own ghosts |
| A level has no online scores | The form for sending is hidden and the text names the levels that have them |
| In a room, but not its host | Start is disabled and says "Waiting for the host" |
| A picture is not drawn yet | An empty place of the same size |
| A button cannot be used now | Half as strong; the focus skips it |

## Limits and risks

| Risk | Answer |
|---|---|
| Motion or pictures slow down a phone | Large parts move without new layout. Eight pictures stay below 250 KB, fonts below 90 KB; a unit test measures both |
| A font does not load | `font-display: swap`; the system font fits too |
| Long names from players break a card | Names wrap at any letter; tested with a 40-letter name |
| Names contain HTML | They are always inserted as text |
| Work on the ball and on sounds changes the same files at the same time | IDs and test IDs of all controls stay the same, except for "Single Player & Missions", which did the same as "Play" and is gone |

## Detailed implementation plan

| Part | File |
|---|---|
| Fonts and their licenses | `apps/web/src/fonts/` |
| Colors, letters, parts, all screens, the HUD | `apps/web/src/style.css` |
| Gallery, editor, customizer, collection | `apps/web/src/mods.css`, and the four `*-screen.ts` files for headers and the Back button |
| Icon drawings (one SVG sprite) and the order of the screens | `apps/web/index.html`; `icon`, `setIcon` and `backButton` in `dom.ts` |
| Focus: `nextControl` (pure, on rectangles), `reachable`, `moveFocus`, `fieldKeeps` | `apps/web/src/menu-nav.ts` |
| The Roll | `apps/web/src/roll.ts`; called by `playFromMenu` in `main.ts` |
| Clock and ball wait while something covers the start | `KatamariGame.held` in `packages/engine/src/game.ts` |
| Photo or map of a level | `apps/web/src/level-pictures.ts` |
| Pictures of crew and finds | `createThumbs`, as in the gallery |
| Falling buttons | `apps/web/src/vfx-overlay.ts` |
| Title camera: behind the ball, swinging slowly, never behind a house | `updateMenuView` in `packages/engine/src/render/camera.ts` |
| Plum rooms and map colors; the map is as large as what was seen | `showroom.ts`, `item-stage.ts`, `automap-scene.ts` in `packages/engine/src/render/`, `minimap.ts` |

`nextControl` takes the control with the smallest `distance along + 2 x gap across + 0.1 x offset across`. Distances along run between centers. The gap is zero for controls that overlap on the other axis, so a wide button below is straight ahead from every column. Left and right need such an overlap.

### Checks

| Check | How |
|---|---|
| No sideways overflow on the 12 screens at 375 x 812, 320 x 568, 812 x 375 and 1440 x 900 | `e2e/ui.spec.ts` measures every visible element; only the content of the sideways scrolling tab rows is left out |
| Touch size of 48 px | Same test |
| Arrow keys and gamepad reach every control of every screen | `e2e/ui.spec.ts` follows every direction from every control it finds and compares with the list of all controls |
| The Roll, the waiting clock, focus rules, held keys, reduced motion | `e2e/ui.spec.ts` |
| `nextControl`, contrast, file sizes | `apps/web/tests/menu-nav.test.ts`, `ui-colors.test.ts` |
| No errors in the console | All browser tests |
| The HUD paints no panel; the pickup card covers no control and not the ball | `playability.spec.ts`, `library.spec.ts` |
| Looks | Screenshots of all screens, compared with this document by a reviewer who did not build it |
