# Lounge

What guests see and hear, and the office of the staff. Next.js and TypeScript; the room
is drawn on a Canvas 2D and the house band is played with Web Audio.

![Thirteen places, and the ways into two of them](../../docs/images/sceneries.jpg)

![The front page looks into the room that plays now](../../docs/images/front-page.jpg)

## It only draws, plays and reports

The backend says what is on stage, where in the song everybody is, and how loud the room
claps. The lounge never decides any of this. Two rules follow, and tests check both:

- **Everybody sees the same room.** Drawing code uses `createRandom` with the show's seed, never `Math.random()`.
- **Nothing covers the YouTube player,** at any window size.

A cue also names the next segment, so the show goes on for a while without a connection.

Pages outside the rooms can be pressed before anything is drawn. They know places and themes only by
name, from `names.ts`, and get the code that draws through `withPictures`. The linter keeps it so.

## Find your way

| Folder in `src` | What is there                                                                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app`           | Pages: the street, a show, tables, ticket stubs, old evenings, `admin`                                                                                                          |
| `components`    | Everything that is not the canvas, by page: `home`, `room`, `ticket`, `my` for what belongs to the guest, `admin`. What several pages use is in `common`                        |
| `stage`         | Everything that is drawn. `room` puts it together: audience, weather, camera, mood. `sceneries`, `seasons` and `performers` are what it can show, and `drawing` has the brushes |
| `live`          | The connection, the server's clock, the cue. `Evening` is what the room needs; a live visit and a memory both provide it                                                        |
| `playback`      | One class per source: own recordings, house band, and one file in `providers` for YouTube, SoundCloud and Vimeo                                                                 |
| `api`           | Requests to the Director                                                                                                                                                        |
| `styles`        | Style sheets by subject. Their order is in `app/globals.css` and `app/admin/office.css`                                                                                         |
| `text`          | All Vietnamese words on screen                                                                                                                                                  |

A new season is one file in `stage/seasons`: it lies over every scenery, and the Director says when.
A new style for the house band is one entry in `playback/styles.ts`, and a new tune one in
`playback/arrangements.ts` and in the [contract](../../contracts/schemas/common/performance.schema.json).
Somebody new in a band is [drawn and heard](../../agent-system/plans/architecture/band-sound-design.md#4-thêm-một-nhạc-cụ):
one entry in `stage/performers/band` and one in `playback/ensemble.ts`.
A new scenery is one file in `stage/sceneries`, its way in under `entrances`, and one entry in
[`sceneries.json`](../../contracts/sceneries.json).

## Work on it

```sh
../../run.sh start        # the services
../../run.sh lounge-dev   # this app with hot reload, at http://localhost:42300
```

| Test                                    | What it covers                                              |
| --------------------------------------- | ----------------------------------------------------------- |
| `npm test`                              | The parts without a browser                                 |
| `npm run build && npm run test:browser` | The room on a desktop and a phone, with a pretended backend |
| `npm run test:stack`                    | Whole evenings on the running stack                         |
| `npm run measure`                       | Frame time, darkness and sound in all sceneries             |
