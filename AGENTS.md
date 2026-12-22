# AGENTS.md

Edgar is a personal GNOME Shell extension, written in TypeScript, that measures the screen live. Speed and accuracy matter more than polish. It targets only GNOME Shell 51 on Wayland (Fedora Silverblue: layer host packages with `rpm-ostree`).

- `docs/architecture.md`: how the overlay, capture, scaling, boxes and tests work, and why they behave as they do. Read it before you change `src/` or `tests/`.

## Commands

Run everything except changesets through `just` (`just --list` shows all recipes):

- `just check`: type-check with `tsc`, test files included.
- `just lint` / `just lint-fix`: Oxlint, with type-aware rules.
- `just format` / `just format-check`: Oxfmt.
- `just test`: Vitest, once.
- `just verify`: all four checks. Run it before you present a diff.
- `just build`: compile `src/` into `dist/`, the loadable extension.
- `just headless [test] [scale]`: GNOME Shell tests in a private headless Shell (`tests/headless/`). Run them before you present a diff that changes `src/`.
- `just dev`: start a nested GNOME Shell with the extension. Test only there and headless, never in the real session.
- `pnpm changeset --<patch|minor|major> edgar -m '<text>'`: add a changeset. Do this for each change that users notice, and include it in the diff you present. Without arguments it asks questions, so always pass them.

`just release` commits, pushes and publishes a release. Run it only when the user asks for a release.

Recipes with a shebang need a writable `XDG_RUNTIME_DIR`. In a sandbox, prefix them with `XDG_RUNTIME_DIR=/tmp`.

Use `pnpm`, not `npm`. The sandbox blocks npm's cache folder.

## Code

- Relative imports name the `.js` file: `import { scanStrip } from './edges.js'`. GJS can't load them without it. `tsc` enforces this through `NodeNext`.
- GNOME imports use the GJS paths (`gi://Meta`, `resource:///org/gnome/shell/ui/main.js`). `src/ambient.d.ts` gives them types.
- Vitest runs in Node, not in GJS. Only test modules that have no `gi://` or `resource://` imports. Keep logic that you want to test in such modules (for example `src/edges.ts`).
- Test files are `src/**/*.test.ts`. `tsconfig.build.json` keeps them out of `dist/`.
- `disable()` must undo everything that `enable()` did: keybindings, actors, signal handlers, timeouts and modal grabs.

## Git

### Commit messages

Use `<emoji> <Title>`: a gitmoji that matches the intent, then a short title in sentence case. Example: `✨ Show the crosshair under the pointer`.

### Commit gate

Stage changes only when the user asks.

1. Complete all checks (`just verify`) and resulting fixes.
2. Present the final diff for review.
3. Wait for explicit approval to commit that exact diff.
4. Commit only while that diff stays unchanged.

Any later change resets the gate. Do not rewrite Git history (`--amend`, rebases that rewrite commits, force pushes) unless the user asks for that exact action.

## Agent skills

### Issue tracker

Issues live in GitHub Issues at `thomasaull/edgar`, used through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
