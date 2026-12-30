# Changelog

## 0.3.1 — Unreleased (pending Marketplace publish, as of 2026-12-31)

- Install Zepa v2.14.0+ (Linux + Windows binaries; macOS pending).
- Docs links fixed to https://zepalang-dev.github.io/Zepa-Docs/
- Removed B4-certified claim: partial B4 (Linux + Windows) only.
- Grammar: `http_serve` / `http_serve_options` highlighting (runtime on master for v2.15, not in v2.14.0).
- New commands: Zepa: Packages Outdated (`zepa pkg outdated`), Zepa: Package Doctor (`zepa pkg doctor`).

## [0.3.0] - 2026-12-27

Full language support for everything usable in Zepa v2.13+, like other languages:

- LSP client completed: untitled files, config sync, file watchers
  (.zp / zepa.toml / zap.toml / zepa.lock), status bar version + LSP state,
  auto-restart on `zepa.path` / `zepa.lsp.enabled` change. Server features
  surfaced: diagnostics, completion, signature help, hover, definition,
  references, highlight, rename, document/workspace symbols, code actions,
  formatting.
- Fallback providers when LSP/binary is unavailable: completion (keywords,
  all builtins, declarations), hover, definition (file + workspace),
  references, highlight, rename, outline + workspace symbols, folding,
  signature help, formatting via `zepa fmt`.
- CodeLens (Run file / Run test), Test Explorer for `test_*`, task provider
  (build/check/test/lint/run) with `$zepa` problem matcher, Problems-panel
  diagnostics from `zepa check --json`, breakpoints gutter for `.zp`.
- 35 commands: run/terminal/dev, check, fmt, lint, doctor, test, build,
  package search/info/add/remove/install/update/lock/clean/publish-dry-run,
  new/init project, web check/routes, db check/plan/inspect, async-check,
  conformance, bootstrap status, docs/releases. Keybindings Ctrl+F5 / Ctrl+Shift+B.
- Grammar expanded: trait/interface/module/public/catch, all stdlib +
  SQLite/crypto builtins, types, annotations, interpolation, operators.
- Snippets 14 -> 26 (trait, interface, module, generic/typed fn, sqlite,
  http-json, json, file, env, await, …). Language config: folding regions,
  on-enter indent rules. New setting `zepa.codeLens.enabled`.

## [0.1.1] - 2026-12-22

### Changed

- Renamed Zap → **Zepa** everywhere (the `.zp` extension is
  unchanged): display name **ZepaLang for VS Code**, language id
  `zepa`, grammar `source.zepa`, commands `zepa.*`, settings
  `zepa.*`, default binary `zepa`, docs/repository links now point
  to ZepaLang-Dev / hidecard/zepa.
- The Marketplace extension id is unchanged
  (`ArkarYan.zaplang-support`) — this is an update to the existing
  listing, not a new extension.

### Added

- Legacy fallbacks: existing `zap.path`, `zap.lsp.enabled`, and
  `zap.check.onSave` settings are still read when the `zepa.*`
  equivalents are unset, and `zap.toml` workspaces still activate
  the extension.

### Fixed

- Snippets now use the `say` statement form (`say value`) instead of
  the invalid call form (`say(value)`); `say` is a statement
  keyword, not a builtin function. The grammar highlights `say` as a
  keyword accordingly.

## [0.1.0] - 2026-12-21

### Added

- Syntax highlighting for Zap (`.zp`) via TextMate grammar
  (`source.zap`, synced with ZapLang-Dev/zap-grammar).
- Snippets: `fn`, `class`, `if`, `for`, `while`, `try`, `say`, `assert`.
- Language-server client for `zap lsp`: diagnostics, completion,
  hover, go-to-definition, rename, document symbols, formatting.
- Commands: **Zap: Run Current File**, **Zap: Check Workspace**,
  **Zap: Format Current File**, **Zap: Doctor**,
  **Zap: Restart Language Server**.
- Run button in the editor title bar and editor context menu.
- Settings: `zap.path`, `zap.lsp.enabled`, `zap.check.onSave`,
  `zap.trace.server`.
- Bracket matching, auto-closing pairs, and indentation rules for
  Zap's colon-and-indent syntax.

## [0.2.0] - 2026-12-27
- Updated for Zepa v2.13.0: registry packages, elif/async snippets+grammar, test/lint/new/search/version commands, docs links.
