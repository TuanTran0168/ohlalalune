# Progress

What is done, what is being worked on and what comes next. The newest state is
always on top; the requirements and the system design say why.

| Part | State | Branch |
|---|---|---|
| Foundation: show, room, chat, voice, tables | In review, [pull request 1](https://github.com/TuanTran0168/ohlalalune/pull/1) | `feat/repo/foundation` |
| Fixes from the three code reviews: Director | Done | `feat/repo/foundation` |
| Fixes from the three code reviews: Realtime | Done | `feat/repo/foundation` |
| Fixes from the three code reviews: Lounge | Done | `feat/repo/foundation` |
| A male singer | In review, [pull request 2](https://github.com/TuanTran0168/ohlalalune/pull/2) | `feat/repo/male-singer` |
| Tickets paid with points: wallet service, saga, ticket desk, `/admin` | In review, [pull request 3](https://github.com/TuanTran0168/ohlalalune/pull/3) | `feat/repo/box-office` |
| Uploaded recordings: [design](../architecture/recordings-design.md), media service, object store, programme composer | In review, [pull request 4](https://github.com/TuanTran0168/ohlalalune/pull/4) | `feat/repo/recordings` |
| [Running for free](../architecture/free-deployment.md): research and decision | Done | `feat/repo/recordings` |
| [Production on one machine](../../../infra/production/README.md) | In review, [pull request 5](https://github.com/TuanTran0168/ohlalalune/pull/5). Tried on a local machine, not on a rented one | `feat/repo/production` |
| [One more song, and old evenings](../architecture/room-memory-design.md): encore, room moments, replay | In review, [pull request 6](https://github.com/TuanTran0168/ohlalalune/pull/6) | `feat/repo/encore` |

## Next

Ideas that were looked at and left for later, with the reason:

| Idea | Why later |
|---|---|
| Own singers and own lounges, set up by the staff | The owner wants it later. Programmes are kept as `jsonb`, so new fields need no migration |
| Dedications paid with points | The saga is there, but a kind word should not cost something before anybody asked for it |
| A real evening with real guests | Only people can do it: phones, voice from outside, a rented machine |

Pull requests are merged in order, 1 to 6, because each one builds on the one before.
