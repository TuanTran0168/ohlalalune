# Progress

What is done, what is being worked on and what comes next. The newest state is
always on top; the requirements and the system design say why.

| Part | State | Branch |
|---|---|---|
| Foundation: show, room, chat, voice, tables | Done, [pull request 1](https://github.com/TuanTran0168/ohlalalune/pull/1) | `feat/repo/foundation` |
| Fixes from the three code reviews: Director | Done | `feat/repo/foundation` |
| Fixes from the three code reviews: Realtime | Done | `feat/repo/foundation` |
| Fixes from the three code reviews: Lounge | Done | `feat/repo/foundation` |
| A male singer | Done, [pull request 2](https://github.com/TuanTran0168/ohlalalune/pull/2) | `feat/repo/male-singer` |
| Tickets paid with points: wallet service, saga, ticket desk, `/admin` | Done, [pull request 3](https://github.com/TuanTran0168/ohlalalune/pull/3) | `feat/repo/box-office` |
| Uploaded recordings: [design](../architecture/recordings-design.md), media service, object store, programme composer | Done, [pull request 4](https://github.com/TuanTran0168/ohlalalune/pull/4) | `feat/repo/recordings` |
| [Running for free and without a card](../architecture/free-deployment.md): a plan. At home behind a tunnel first; what has to change before hosted services are enough | Planned, nothing is on the internet | `feat/docs/deploy-plan` |
| [Production on one machine](../../../infra/production/README.md) | Done, [pull request 5](https://github.com/TuanTran0168/ohlalalune/pull/5). Tried on a local machine, not on a rented one | `feat/repo/production` |
| [Music rooms around the clock](../architecture/music-rooms-design.md): arranged by the Director, changed while guests listen | Done, [pull request 11](https://github.com/TuanTran0168/ohlalalune/pull/11) | `feat/repo/music-rooms` |
| [Many rooms at once](../architecture/parallel-rooms-design.md): walk from room to room, a calendar without end, one round of leases, load test with ten rooms | Done, [pull request 15](https://github.com/TuanTran0168/ohlalalune/pull/15) | `feat/repo/parallel-rooms` |
| [Notices and letters](../architecture/notices-design.md): reminders, free places, cancellations, a switch for each | Done, [pull request 16](https://github.com/TuanTran0168/ohlalalune/pull/16). No real letter was ever sent: that needs an account at a mail provider | `feat/repo/notifications` |
| Every screen at phone size: two rows of actions, a clear face for the singer, a shorter office | Done, [pull request 17](https://github.com/TuanTran0168/ohlalalune/pull/17). Never tried on a real phone | `feat/fe/phone-screens` |
| Sleep timer: the music fades out after 15, 30 or 60 minutes. Kept in the browser, because only this guest goes silent and the evening goes on | Done, [pull request 18](https://github.com/TuanTran0168/ohlalalune/pull/18) | `feat/fe/sleep-timer` |
| [Notices on the phone](../architecture/notices-design.md): Web Push, and the lounge on the home screen | Done, [pull request 19](https://github.com/TuanTran0168/ohlalalune/pull/19). Never tried with a real phone or a real push service | `feat/repo/web-push` |
| [Favourite songs](../architecture/favourite-songs-design.md): a heart in the room, where to hear a song again, news of evenings that have it | Done, [pull request 20](https://github.com/TuanTran0168/ohlalalune/pull/20) | `feat/repo/favourite-songs` |
| The front page looks into the room that plays now, the calendar shows the inside of each place, and the name of the song stays in the room. Every card used to show the same closed door | Done, [pull request 21](https://github.com/TuanTran0168/ohlalalune/pull/21) | `feat/fe/open-window` |
| Three more tunes of the house band (slow rock, bossa, swing), and three music rooms instead of one | Done, [pull request 22](https://github.com/TuanTran0168/ohlalalune/pull/22) | `feat/repo/more-music` |
| [Seasons](../architecture/seasons-design.md): Christmas, Tết and mid-autumn in every scenery, a switch for each | Done, [pull request 23](https://github.com/TuanTran0168/ohlalalune/pull/23) | `feat/repo/seasons` |
| [Statistics](../architecture/statistics-design.md): how the house does, what happened in each evening, and a way to relive it | Done, [pull request 24](https://github.com/TuanTran0168/ohlalalune/pull/24) | `feat/repo/statistics` |
| [Simulated guests](../architecture/company-design.md) in music rooms: they clap, chat and answer, are always marked, and never count | Done, [pull request 25](https://github.com/TuanTran0168/ohlalalune/pull/25) | `feat/repo/company` |
| Simulated guests have characters and voices of their own, and say what they are when asked | Done, [pull request 26](https://github.com/TuanTran0168/ohlalalune/pull/26) | `feat/be/company-characters` |
| Two simulated guests talk with each other in a long silence, and stop when a person speaks | Done, [pull request 28](https://github.com/TuanTran0168/ohlalalune/pull/28) | `feat/be/company-exchanges` |
| The guest sees who they are: a character with a name that does what they press, while the crowd only does what others do. Drinking can be heard and the glass empties | Done | PR 29 |
| Nothing jumps or stops for a moment: panels slide, the singer walks to the new place, the screen comes down, sounds are prepared in small pieces | Done | PR 30 |
| Messages stay: whoever comes later reads what was said, page by page. They used to disappear after 24 hours | Done | PR 31 |
| The local stack has a manager for `/admin` from the start, and refuses to make it where the site is served over HTTPS | Done, [pull request 32](https://github.com/TuanTran0168/ohlalalune/pull/32) | `feat/be/local-account` |
| The office looks like a place to work in: a rail of screens with signs, a picture of every place, real switches. Every screen is one entry in `officeScreens.tsx` | Done, [pull request 33](https://github.com/TuanTran0168/ohlalalune/pull/33) | `feat/fe/office` |
| A link from YouTube becomes a song of an evening or a music room, after the staff have seen that it plays here. The player tells the length, because oEmbed does not and the data API needs a key | Done, [pull request 34](https://github.com/TuanTran0168/ohlalalune/pull/34) | `feat/repo/youtube-links` |
| A music room of Vietnamese ballads: eleven official videos, never downloaded, never for sale. VCPMC still has to be asked before the public comes in | Done, [pull request 36](https://github.com/TuanTran0168/ohlalalune/pull/36) | `feat/repo/ballad-room` |
| Five very old tunes from England, Scotland and America take turns with those of the house. [Why they are free](../product/music-rights.md) | Done, [pull request 38](https://github.com/TuanTran0168/ohlalalune/pull/38) | `feat/repo/old-tunes` |
| CI checks only what a change touches, and not again after the merge | Done, [pull request 41](https://github.com/TuanTran0168/ohlalalune/pull/41) and [43](https://github.com/TuanTran0168/ohlalalune/pull/43) | `fix/ci/fewer-minutes` |
| The lounge is easier to find one's way in: screens lie by page in `components`, and everything that is drawn lies in `stage` | Done | `refactor/fe/folders` |
| Every container says what it is: [the names](../../../infra/README.md#look-inside) | Done | `refactor/repo/container-names` |
| [Eleven places](../architecture/venues-design.md): five new ones, three of them under the open sky and one in daylight. Every place has a band that suits it, and the singer has a face, hands and three cuts of clothes | Done, [pull request 50](https://github.com/TuanTran0168/ohlalalune/pull/50) | `feat/repo/new-venues` |
| [Watching the singer while a video plays](../architecture/venues-design.md#4-xem-ca-sĩ-khi-bài-phát-từ-youtube): the player moves to its corner, whole and uncovered. Every guest chooses for themselves | Done, [pull request 51](https://github.com/TuanTran0168/ohlalalune/pull/51) | `feat/fe/singer-view` |
| [Music that follows the hour](../architecture/music-by-hour-design.md): parts of the day with a theme, kinds of music and a place. One round lasts exactly a day, so nobody has to change it | Done, [pull request 52](https://github.com/TuanTran0168/ohlalalune/pull/52) | `feat/repo/music-by-hour` |
| [Dressing the stage](../architecture/stage-look-design.md): the band, the clothes, the weather and the flowers are chosen next to a picture of the result; length and tempo of the tunes of the house band | Done, [pull request 53](https://github.com/TuanTran0168/ohlalalune/pull/53) | `feat/repo/stage-look` |
| Moves looked at frame by frame: a hand takes the glass, arms rise and sink, no musician is cut off by the edge of a phone | Done, [pull request 54](https://github.com/TuanTran0168/ohlalalune/pull/54) | `fix/fe/smoother-moves` |
| The singer has gestures, one for each phrase, and the band sways. A new gesture is one entry in `singingGestures.ts` | Done, [pull request 55](https://github.com/TuanTran0168/ohlalalune/pull/55) | `feat/fe/singing-gestures` |
| [The guest finds the songs](../architecture/guest-experience-design.md#2-bài-hát-trong-phòng): what was sung, what is sung and what comes, each with a heart | Done | PR 59 |
| [Finding a room](../architecture/guest-experience-design.md#4-tìm-phòng-ở-trang-chủ): low cards, a filter by kind of music, and one way to everything a guest owns | Done | PR 61 |
| [Finding a song](../architecture/guest-experience-design.md#tìm-bài-hát): by title or singer, without accents too, and where it is heard soonest | Done | PR 109 |
| [A cast of nine fictional singers](../architecture/stage-look-design.md#6-dàn-ca-sĩ-của-nhà): looks, clothes and voices of their own, cast by kind of music | Done | PR 63 |
| [People on stage look like people](../architecture/stage-look-design.md#7-người-trên-sân-khấu-trông-như-người): modelled faces, hair and cloth, stage light over everybody, and a manner of singing for each | Done | PR 66 |
| [A closed chat is not a silent room](../architecture/guest-experience-design.md#3-biết-có-người-đang-nói): unread count, the newest words above the actions, and phrases for whoever has not spoken | Done | PR 60 |
| [Guests ask for songs in a music room](../architecture/guest-songs-design.md), from its list or by link. Every place with music is one strategy: YouTube, SoundCloud and Vimeo play, Spotify, Zing MP3, NhacCuaTui and Apple Music are told apart and explained | Done. The three players were tried with real links in Edge; not on a real phone | PR 67, 68 and `feat/fe/guest-songs` |
| The singer and the band come first while a song plays in the player of another place: its picture is small in its corner until a guest enlarges it | Done | PRs 71 and 72 |
| People on stage move in every picture, and nothing jumps: [how](../architecture/stage-look-design.md) | Done. Not seen on a real phone | PR 74 |
| The root README has one diagram, and every folder says what is in it | Done | PR 73 |
| [The staff paste links from the same places as guests](../architecture/guest-songs-design.md#nhân-viên-dán-link-cho-chương-trình-của-nhà), for evenings and for music rooms | Done | PR 75 |
| [The staff paste many links at once](../architecture/guest-songs-design.md#dán-cả-loạt): each one is looked up, and what cannot play says why | Done | PR 77 |
| [Arms and legs stay on their bodies](../architecture/stage-look-design.md#7-người-trên-sân-khấu-trông-như-người): one skeleton for singers and musicians | Done | PR 78 |
| [A modern band](../architecture/venues-design.md#3-ban-nhạc-là-danh-mục-không-phải-một-hình): a full drum kit, electric guitar and bass, trumpet, violin, and three new line-ups | Done | PR 79, and PR 80 for the posters |
| [The house band sounds like who is on stage](../architecture/band-sound-design.md): saxophone, trumpet, violin and electric guitar answer the singer and take half of every other round | Done. The owner listened and liked it | PR 83 |
| [The music goes before the picture](../architecture/stage-look-design.md#7-người-trên-sân-khấu-trông-như-người): a recording no longer freezes when the stage draws more than the computer can take | Done. Not tried on a weak computer or a real phone | `fix/fe/stage-gives-way` |
| A film of a visit in the README, and pictures of all thirteen places, filmed again with the new light | Done | `feat/docs/visit-film`, `feat/docs/new-look-film` |
| [The singer first, and a video without buttons](../product/product-requirements.md#sân-khấu-và-phát-nhạc): the video is always small at first, and the player ignores the mouse while it runs. Whether YouTube minds is not clear, so a guest can switch it off | Done | `fix/fe/singer-button`, `feat/fe/mouse-passes-video` |
| [Walking from one room to the next](../architecture/venues-design.md#cổng-vào-của-từng-nơi): out of one place, in front of the other and in, with a gate, a way to open and a sound for each | Done | `feat/fe/walk-between-rooms`, `feat/fe/gates-of-their-own` |
| [A clear vault above a valley, and a beach at sunset](../architecture/venues-design.md#2-các-khung-cảnh-mới) | Done | `feat/fe/outdoor-venues` |
| [Chairs and bands like those of real places](../architecture/venues-design.md#ghế-ngồi) | Done | `feat/fe/chairs-and-bands` |
| [One command for the music rooms](../architecture/system-design.md#52-công-cụ-dòng-lệnh), and four rooms with ballads. Ask the singer's side about the room filmed by fans before the public comes in | Done | `feat/be/seed-rooms`, `feat/repo/ballad-rooms` |
| [More clothes and instruments](../architecture/venues-design.md#nhạc-công-mặc-gì), after photographs of real ones: six costumes with their own cloth, dan tranh, bamboo flute, accordion and cello with a sound each, and a band that dresses for the evening | Done. Nobody who plays them has listened to the new sounds yet | `feat/fe/wardrobe-and-instruments` |
| Videos without captions, which a guest can switch on | Done | `feat/fe/captions-off` |
| [The singer dresses for every song](../architecture/stage-look-design.md#trang-phục-theo-từng-bài), and goes into the wings to change | Done | `feat/be/costume-per-song` |
| [Five more seasons](../architecture/seasons-design.md): Valentine, the 8th of March, lotus and flamboyant, Halloween, daisies. Only one at a time, and Tet goes first | Done | `feat/be/more-seasons` |
| [Light and depth](../architecture/stage-look-design.md#8-ánh-sáng-và-chiều-sâu): soft beams, a blurred backdrop, the moon of the house, reflections, amber buttons and a glass bar. 60 frames a second in all thirteen places | Done. Not tried on a real phone | `feat/fe/stage-light` |
| [Quiet when nobody is there](../architecture/free-deployment.md#4-cách-c-cần-gì-trước): the outbox waits to be told, a page loads only the shows that changed, and Redis is not told what nobody listens to | Done. Not yet tried with a free plan | `refactor/be/quiet-when-empty`, `feat/be/quiet-redis` |
| [Themes of the house](../architecture/theme-design.md): lacquer, old print and woodcut besides the usual look, chosen by the staff for the house or for one room | Done. Not tried on a real phone | `feat/be/house-themes`, `feat/fe/house-themes`, `feat/fe/print-themes` |
| [Old data is removed by rules in a file](../architecture/housekeeping-design.md): tables, Kafka and files, with plugins, and a limit for the logs of containers | Done | `feat/repo/tidy-history` |
| [Commands a newcomer understands](../../../README.md#run-it): `start`, `start-essential` with 7 containers instead of 16, `seed`, `seed-evening`, `stop`. The guide is four steps | Done | `feat/repo/start-commands` |
| [Buttons in the light of the lamps](../architecture/theme-design.md#vẽ) of the room | Done | `feat/fe/room-lights` |
| Listening: two volumes, screen, headset keys | Done, [pull request 9](https://github.com/TuanTran0168/ohlalalune/pull/9) | `feat/fe/listening` |
| [One more song, and old evenings](../architecture/room-memory-design.md): encore, room moments, replay | Done, [pull request 6](https://github.com/TuanTran0168/ohlalalune/pull/6) | `feat/repo/encore` |
| [Listening diary](../architecture/listening-diary-design.md): every song a guest was there for, by day, with a heart and the way to where it is sung next. One row for a song, a switch for the guest and one for the house | Done | PR 137 |
| The database rests when nobody is in the house: no scan of the whole history every second, and far fewer pings | Done | PR 138 |
| The Director tidied: one loop for work in rounds, requests by subject | Done | PR 139 |
| The lounge tidied: style sheets by subject, one way to try something. The front page can be pressed before its pictures are here: 126 KB of script instead of 216 | Done | PR 140 |

## Next

Ideas that were looked at and left for later, with the reason:

| Idea | Why later |
|---|---|
| Own singers and own lounges, set up by the staff | Listening comes first. Programmes are kept as `jsonb`, so new fields need no migration |
| Dedications paid with points | The saga is there, but a kind word should not cost something before anybody asked for it |
| Music goes on in the foyer, quieter, as if through the door | An iPhone does not let a page turn a video down, so it would be right on some machines only |
| A real evening with real guests | Only people can do it: phones, voice from outside, a rented machine |

Pull requests go into `staging`, and from there into `main` when everything passes: [Git convention](../../rules/git-convention.md).
