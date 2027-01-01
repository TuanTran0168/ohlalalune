# Tools

Programs that help to build and check the project. None of them runs in production.

| Folder | What it does | Start it with |
|---|---|---|
| [`load-test`](load-test) | Sends thousands of guests into a room and writes a [report](load-test/latest-report.md) | `./run.sh load-test` |
| [`chaos`](chaos) | Kills services during a show, or while tickets are sold, and checks what guests notice | `./run.sh chaos-director`, `./run.sh chaos-box-office` |
| [`pretend-push`](pretend-push) | Stands in for the push services of browsers, so that tests send real notices | Starts with the local stack |
| [`ci`](ci) | Chooses which checks a pull request needs | GitHub Actions |
