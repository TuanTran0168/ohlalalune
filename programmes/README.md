# Programmes

Evenings and music rooms as text files. An evening has `mode: once` and ends; a room has
`mode: loop` and never closes. The office at `/admin` makes the same things without a file.

| File | What it is |
|---|---|
| [`always-open-room`](always-open-room.yaml) | The room that never closes: tunes of the house and very old ones |
| [`around-the-clock-room`](around-the-clock-room.yaml) | Follows the hour: light in the morning, jazz at night |
| [`ballad-room`](ballad-room.yaml) | Vietnamese ballads from the official videos on YouTube |
| [`masked-ballads-room`](masked-ballads-room.yaml), [`untold-love-room`](untold-love-room.yaml), [`misty-night-room`](misty-night-room.yaml) | Ballads that masked singers sang on television, from the channels of the producer |
| [`bui-anh-tuan-fans-room`](bui-anh-tuan-fans-room.yaml) | Bùi Anh Tuấn in lounges, filmed by fans. **Not from the singer's channel:** ask before the public comes in |
| [`cellar-room`](cellar-room.yaml) | Swing and bossa between brick walls |
| [`quiet-room`](quiet-room.yaml) | Slow songs for a late hour |
| [`moonlit-wharf`](moonlit-wharf.yaml) | A trial evening with videos |
| [`velvet-night`](velvet-night.yaml) | An evening with tickets |

To open a room of your own, copy one of the `-room` files, give it another `title` and run
`./run.sh seed` (PowerShell: `.\run seed`). Run it again after every change: it finds a
room by its title, and never opens one twice.

What may be played, and why: [music rights](../agent-system/plans/product/music-rights.md).
