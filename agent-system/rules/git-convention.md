# Git convention

Branches: `feat/<scope>/<topic>`, `fix/<scope>/<topic>`, `refactor/<scope>/<topic>`,
where scope is `fe`, `be`, `docs`, `ci` or `repo`. Branch from `main`.

Commits:

```txt
[ACTION][SCOPE][branch-name]: Short description in English
```

- ACTION: `INIT`, `ADD`, `UPDATE`, `FIX`, `REMOVE`, `REFACTOR`
- SCOPE: `FE`, `BE`, `DOCS`, `CI`, `REPO`

One concern per commit and per pull request. CI must be green before merging.
Agents commit locally; they push, open or merge pull requests only when the
owner asks.
