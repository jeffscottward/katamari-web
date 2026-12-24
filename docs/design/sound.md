# Sound design

![Before: every item one beep, note loops, own files gone after a reload. After: 37 item voices, recorded music, own files kept](./img/sound-plan.svg)

This document says how Bundlebop sounds: the music, what an item says when the ball picks it up, and how players use their own music files.
It belongs to the [art bible](../art-bible.md). The sounds of menus are not part of it.

## Problem

- The seven music tracks were loops of 12 to 32 notes played by three oscillators. The owner does not like them.
- All 363 items used the same short rising beep. Its pitch changed with size, streak and material, but no sound told the player what the item was.
- Rolling over many small items started one more beep for each, all at once.
- Players could load their own music files, but the files were gone after a reload.

## Goals and non-goals

- A player can tell a cow, a car and a teacup apart by ear.
- The music is cheerful and sounds like a band, not like a test tone.
- Players add their own music files once and hear them on the next visit too.

**Not part of this work:** menu sounds, menu styling, ball physics, and audio files in packs ([roadmap](../v2-roadmap.md), item 15).
A pack is a folder with levels, objects or characters that anyone can add.

## Limits

- The repository and the site are public. No music, sound or picture from another game goes in, also not for a short time.
- Music must be CC0 or CC BY. The repository and the credits in the game name title, artist, licence, source and what we changed.
- No paid service. Files of players never leave their device.

## Principles

| Principle | What we do with it |
|---|---|
| "Caught" is one friendly sound, always of the same kind | Every pickup has the same pop |
| What was caught comes second, and is short | One voice per kind of item, up to 1 s |
| Music carries the mood, effects carry the information | At the default volumes the loudest part of a voice is well above the average level of the music (5 to 9 dB, depending on how it is measured) |
| Cheerful and playful, not dark, slow or chiptune | The list of music below |

## Music

We measured 105 free tracks for mood and tempo and chose eight, one for each place. All are by Kevin MacLeod, CC BY 4.0.

| ID | Style | Plays in |
|---|---|---|
| `zazie` | Lounge with voices and mouth trumpet | Title, free-roll level (it names no track) |
| `quirky-dog` | Light swing with horns | Buttonhook City |
| `beachfront-celebration` | Island pop with steel drums | Picnic Park |
| `daily-beetle` | Ukulele, music box, toy piano | Pillowfort Room |
| `jaunty-gumption` | Marimba and flutes | Sunbeam Study |
| `bossabossa` | Bossa nova | Clover Courtyard |
| `modern-jazz-samba` | Samba with flute and guitar | Starlight Market |
| `onion-capers` | Piano and tuba | Carnival Midway |

**What plays**, first match wins: a track chosen in Options (until the next level or the title screen), files of the player, the track of the place.

- A track of the game repeats until the player goes to another place.
- A level that names no track, or one that is gone (levels that players saved with an old ID), plays the title track.
- The files are MP3 at 112 kbit/s, 1.7 to 3 MB each, 18 MB together. The browser gets a file only when it is needed, at the same time as the models of the level.
- Until a new file is loaded, the old file plays on. When the new one cannot be loaded, the music stops and a message says so once. The next level tries again.

The seven note tracks of the old synth are deleted, four in the engine and three in the Bundlebop pack.
The synth stays for packs that bring note tracks. The carnival pack keeps `calliope-caper` as the example of that format; it is in the gallery, but no level plays it.

These tracks are listed in the site and not in a pack, against the rule that a track is a data file of a pack. That is an exception until packs can hold audio files. A level in a pack may name them, but outside this site such a level has no music.

## Item sounds

A pickup has two parts:

1. **Pop**, always the same recipe. Its pitch climbs a pentatonic scale with each pop and stays at the top. A break of 1.1 s starts it again. Large items pop lower.
2. **Voice**, 0.05 s later: what the item is.

| Family | Voices |
|---|---|
| People and animals | person, cat, dog, cow, sheep, pig, horse (hooves), duck, goose, hen, bird, mouse, frog, bug |
| Things that move | horn, siren, whistle, bike-bell, whoosh |
| Materials | metal, wood, glass, ceramic, plastic, cloth, paper, stone |
| Kinds of things | food, plant, toy, ball, drum, chime, strum, phone, gadget, magic |

Examples: a cow has `pickup_cow`, a blue car `pickup_horn`, a teacup `pickup_ceramic`, a baker `pickup_person`.

Voices are recipes for the synthesizer of the browser, not audio files: oscillators and noise through filters that move like a mouth.
They need no download and no licence of others. All are set to the same loudness, measured without the bass that a phone speaker cannot play. On headphones the deep ones (drum, stone, ball) are louder.

**Many pickups at once:**

- Pops start at least 0.06 s apart. When a pop is left out, the voice can still play.
- Voices start at least 0.09 s apart, and the same voice at least 0.35 s apart. A cow or a car does not wait for a material.
- At most three voices play together, and each added voice is quieter (1, 0.71, 0.58).
- Materials, food and plants use at most two of the three, so a cow is heard in a heap of cushions.
- A skipped sound is not played later.

## Files of the player

- **Options, Add my own music** takes audio files up to 150 MB each. The first one plays at once, or when the game goes on after a pause.
- The browser keeps them on this device (IndexedDB). On the next visit they play by default, on the title screen and in every level, one after the other.
- **Options, Remove my files** deletes only these files. The track of the place plays again.
- A file that the browser cannot decode leaves the list and the storage, with a message. After a passing fault the file stays.
- When a file cannot be saved, it plays now and a message says that it is not kept.
- The game does not upload these files. A browser test checks that an added file is in no request.

## Alternatives we did not take

| Alternative | Why not |
|---|---|
| Music from another game | Not ours to publish. Players can add files they own on their device |
| Better music from our own synth | Three oscillators do not sound like a band |
| Recorded clips for the voices (CC0) | A download, a decoder path and a source record for each clip. The next step if a voice is not liked |
| Music from a URL straight into the audio element | Safari plays media only from servers that answer range requests, and our host does not. We load the whole file and play it from memory |
| Music decoded into Web Audio buffers | About 80 MB of memory for a 3 MB track |
| Keeping files as Blob objects in the storage | Safari has lost such blobs after a restart, so we store plain bytes |

## Risks

| Risk | What we do |
|---|---|
| iOS lets a page start sound only after a touch ends | Each touch start, touch end and key press tries again. Until the first file is loaded, a silent clip plays in the touch, so that the element may play later |
| A phone call or an app switch stops the sound | The next touch starts it again |
| A locked phone keeps playing | Music stops while the page is hidden, also when the play button of the lock screen is used |
| `volume` of an audio element does nothing on iOS | The element stays at full volume and runs through the mixer of the game |
| Safari may delete the storage of a site after seven days of use without a visit | The game asks for persistent storage. If Safari refuses, players add their files again |
| In a private window the files are gone when it closes | The game cannot detect this |
| Wrong or missing music credit | A test compares files, track list and credits |

**Open:** nobody has tried this on a real iPhone yet. The site is a prototype, so this does not stop the release. Check: first tap, level change, lock and unlock, phone call, silent switch, reload with own files.

## Detailed Implementation Plan

| File | Change |
|---|---|
| `packages/engine/src/audio/item-sounds.ts` | New: recipes, loudness, the pop, `itemSoundFor(pickup, material)` |
| `packages/engine/src/audio/pickup-mix.ts` | New: `PickupMix.plan(now, sizeCm, sound)` decides what is heard, as pitch and volume of pop and voice, or `null`. It makes no audio calls, so tests can run it. `reset()` runs at the start of a mission |
| `packages/engine/src/audio/local-tracks.ts` | New: `LocalTrackStore` (`list`, `load`, `save`, `remove`, `clear`) and its IndexedDB version: database `katamari-music`, stores `tracks` (title, type, size, date) and `sounds` (bytes), one transaction for both |
| `packages/engine/src/audio/music-player.ts` | One player for recorded tracks, note tracks and files of the player. The four built-in note tracks go |
| `packages/engine/src/audio/sound-engine.ts` | A pickup asks for the item sound and `PickupMix`. Every pickup is logged as `pickup:<sound>`, also when it is not heard |
| `packages/engine/src/game.ts` | Option `soundtrack`. A level or the title calls `music.playFor(trackId)`. Music stops while the page is hidden |
| `scripts/lib/item-sounds.mjs` | New: which item has which sound. The four pack generators use it |
| `packages/pack-*/`, `packs/carnival/` | `sounds.pickup` of every item, `musicTrackId` of every level, generated |
| `apps/web/src/soundtrack.ts`, `apps/web/src/music/` | New: the track list, the files and their credits |
| `apps/web/src/main.ts`, `apps/web/index.html` | Credits with links, texts of Options, no more claims that all music is ours |
| `apps/web/src/editor-screen.ts` | A level without music says "Title track" |
| `README.md`, `docs/art-bible.md`, `docs/architecture.md` | The music is licensed, not ours; its tracks are the exception to "a track is data of a pack" |
| `docs/make-packs.md`, `docs/play.md` | Names of item sounds for pack authors; how files of the player work |

**From item to sound.** The field `sounds.pickup` exists already, and the schema does not change. The sound engine gets the name by the object ID of the pickup event.
When the name is missing or not known, the material (`sfxCategory`) decides: soft is cloth, organic is plant, electronic is gadget, the others have a voice of the same name, and no material is plastic.
So packs from before this change still work.

**Music player.** Its state is the current track, wanted or stopped, paused by the menu, and page hidden. One function makes the sound match this state.
A file that arrives after another track was chosen is dropped.
Changes of the storage run in order, so Remove my files also deletes a file that is still being saved.

The database is called `katamari-music` like the other browser storage of the site (`katamari-mods`, `katamari-web-ghosts`). It is next to the player and not in
`packages/mods`, whose tables hold checked packs.

**Tests**

- `packages/engine/tests/audio.test.ts`: every item of every pack names a known sound; people, animals, cars, metal, wood, food, toys and plants differ;
  200 pickups in 2 s stay within the limits; the player with a memory store: reload, order, clear, full storage, broken file, slow loading.
- `apps/web/tests/soundtrack.test.ts`: every file has a track and a row in the credits; every level names a known track.
- `e2e/sound.spec.ts`: music is heard after a tap and changes with the level; a tone file is added, heard, heard again after a reload, in no request, and gone after Clear Local; the credits name every track.
- `phase2`, `phase4` and `katamari.spec` expected the old tracks and change.

## Proof

A sound classifier (Audio Spectrogram Transformer, trained on AudioSet) listened to each recipe:

| Heard as what it is | Heard as something close | Heard only as "sound effect" |
|---|---|---|
| pop, person, cat, dog, cow, sheep, pig, duck, goose, hen, frog, bird, horn, siren, phone, metal, glass, ceramic, drum, bike-bell, chime, ball | mouse (chirp), bug (insect, weak), whoosh, strum, plastic (plop), magic (ding) | horse, whistle, wood, stone, food, plant, paper, cloth, toy, gadget |

Short knocks and rustles have no strong class of their own, so the right column does not say that they are bad, only that this check cannot tell.
A classifier is not an ear: nobody has done a listening test yet. A voice that is not liked is one recipe to change.
