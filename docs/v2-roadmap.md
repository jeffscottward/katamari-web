# Version 2 suggestions

Not built yet. Ordered by how much a player would notice, with the reason it was left out.

## Worlds and play

1. **Scale jumps.** Grow from a room to a street to a city in one level, with parts of the world loading and leaving as the ball grows. Needs level streaming.
2. **More mission types.** Collect only one kind of thing, reach an exact size, beat a time. The level format already has `objectives`, but only the size decides a win today.
3. **Moving things.** Cats, cars and people that walk around and run away when the ball is larger. Needs a path format in levels and shared movement in rooms.
4. **Two players on one ball**, and split screen on one computer.
5. **More of the story:** cut scenes, a home planet that shows the stars you made, collections with stories about the objects.

## Online

6. **Community levels in rooms and on the leaderboard.** The server only knows the levels of the core packs. It would build its score catalog from `packs/` as the site does.
7. **See each other's character and ball** in rooms. Needs a look field in the room protocol and a rule for pack files that other players do not have.
8. **Server-side replay.** Run the simulation on the recorded input instead of checking limits. This closes the remaining ways to fake a score.
9. **Accounts**, optional, to keep levels, characters and ghosts across devices.

## Making things

10. **3D view in the level editor**, with a tilted camera and walls that can turn by any angle. Today the editor is a plan view.
11. **Shape and paint tools** for objects and characters inside the game, so nobody needs Blender.
12. **Send a level in from the game.** A button that opens the pull request, so nobody needs Git. Needs a GitHub sign-in and a small server part.
13. **Ratings and featured packs.** Today a review before the merge decides what goes in.
14. **Load module packs when they are first used.** Today all load at every start. That is 70 KB now; it matters when there are many (above about 3 MB).
15. **Audio files in packs**, with size limits and a license field, and new item sounds from packs.

## Looks and speed

16. **Real photo models** as a second model per object. The format has room for it (`pbrAsset`).
17. **Instanced drawing**, so levels can hold ten times as many objects on a phone.
18. **Contact shadow** under a small ball, and sharper shadows near the ball.
19. **Offline start.** A service worker, so the game opens without a connection and can be installed like an app.
20. **Smaller first download.** Load the story chapters when they are opened; today all built-in models come at once.
21. **More languages** and a high-contrast mode.
