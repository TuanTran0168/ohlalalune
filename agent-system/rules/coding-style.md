# Coding style

1. **No magic values.** Numbers and strings with a meaning become named constants.
2. **No abbreviated names.** `configuration`, not `cfg`.
3. **Explicit beats clever.** One function does one thing, and its name says what.
4. **Comments say why,** never what the next line does.
5. **No layer, interface or pattern for show.** Add one when there are two real
   implementations, or a concrete failure it prevents.
6. **Every call that leaves the process has a time limit,** and every queue a size limit.
7. Code, comments and commits are in English. Words on screen are in Vietnamese
   and live in `apps/ohlalalune-lounge/src/text`.

| Kind | Convention |
|---|---|
| Constants | TypeScript and Rust `UPPER_SNAKE_CASE`, Go `camelCase` |
| Times | Integers in fields ending with `AtMilliseconds`, UTC |
| Booleans | Start with `is`, `has`, `can` or `should` |

Formatting is done by `gofmt`, `rustfmt` and Prettier; CI rejects the rest.
