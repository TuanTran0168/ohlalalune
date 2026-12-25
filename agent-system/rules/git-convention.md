# Git convention

Branches: `feat/<scope>/<topic>`, `fix/<scope>/<topic>`, `refactor/<scope>/<topic>`,
where scope is `fe`, `be`, `docs`, `ci` or `repo`. Branch from `staging`.

```txt
feat/…, fix/…  ──pull request──▶  staging  ──pull request──▶  main
```

- **`staging`** is where finished work meets. A pull request goes in once the
  checks of the parts it touches pass.
- **`main`** is what can be put on a server at any time. It is only changed by a
  pull request from `staging`, when CI is green on everything, `make test-stack`
  passes on `staging`, and nothing in it is known to be broken.
- Both use merge commits. Something urgent on a server: `fix/…` from `main`, a
  pull request into `main`, and then `main` into `staging`.

Commits:

```txt
[ACTION][SCOPE][branch-name]: Short description in English
```

- ACTION: `INIT`, `ADD`, `UPDATE`, `FIX`, `REMOVE`, `REFACTOR`
- SCOPE: `FE`, `BE`, `DOCS`, `CI`, `REPO`

One concern per commit and per pull request. CI must be green before merging.
Agents commit locally; they push, open or merge pull requests only when the
owner asks.
