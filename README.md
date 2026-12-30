# ZepaLang for VS Code

Full language support for the [Zepa programming language](https://zepalang-dev.github.io/Zepa-Docs/)
(`.zp`, v2.14+) in Visual Studio Code — like other languages, everything
usable in the current Zepa version is wired up.

Status: Marketplace (`ArkarYan.zaplang-support`) is at 0.3.0; repo
main is 0.3.1, pending Marketplace publish. Requires Zepa v2.14+.

```zepa
fn greet(name):
    return "Hello, " + name + "!"

let people = ["Aung", "May", "Smith"]
for person in people:
    say greet(person)
```

## Features

- **Language server** (`zepa lsp`): diagnostics (push + pull), completion,
  signature help, hover, go-to-definition, find references, document
  highlight, rename (with prepare), document & workspace symbols,
  code actions (quickfix / source / organize imports), formatting
- **Fallback providers** when the binary is missing or LSP is disabled:
  completion (keywords, all builtins, your declarations), hover,
  definition (same file + workspace), references, highlight, rename,
  outline symbols, workspace symbols, folding, signature help, formatting
- **Syntax highlighting** — keywords (incl. `elif`, `async`/`await`,
  `trait`, `interface`, `module`), all stdlib + SQLite/crypto builtins,
  types, annotations, string interpolation, operators
- **Snippets (26)** — `fn`, `afn`, `gfn`, `tfn`, `class`, `trait`,
  `interface`, `module`, `if`/`elif`, `for`, `while`, `try`, `sqlite`,
  `httpjson`, `json`, `readfile`, `env`, `await`, `test`, `main`, …
- **CodeLens** — ▶ Run file, ▶ Run test on `test_*` functions
- **Test Explorer** — discovers `test_*` functions, runs them with
  `zepa test --filter <name> --json`
- **Tasks** — `zepa: build / check / test / lint / run current file`
  with a `$zepa` problem matcher
- **Problems panel** — `zepa check --json` diagnostics (command or on save)
- **Status bar** — Zepa version + LSP state, click for Doctor
- **37 commands** (below), editor title/context menus, keybindings
  (`Ctrl+F5` run, `Ctrl+Shift+B` check), bracket matching, auto-indent,
  folding regions (`# region` … `# endregion`)

Highlighting, snippets and fallback providers work with no other install.
LSP and run/check/test/build/package commands need the `zepa` binary.

## Requirements

Install Zepa v2.14.0+ and put `zepa` on your PATH, or set `zepa.path`:

- Releases: <https://github.com/hidecard/zepa/releases/tag/v2.14.0>
  (Linux + Windows binaries; macOS pending)
- Source: <https://github.com/hidecard/zepa>

```sh
zepa --version
```

## Commands

| Area | Commands |
|---|---|
| Run | Run Current File, Run in Terminal, Dev Server |
| Quality | Check Workspace/File, Format, Lint Workspace/File, Doctor, Restart Language Server, Async Check, Conformance, Bootstrap Status |
| Test/Build | Test Workspace, Run One Test, Build Workspace |
| Packages | Search, Info, Add, Remove, Install, Update, Outdated, Package Doctor, Lock, Clean, Publish (Dry Run) |
| Project | New Project (hello/cli/api/library), Init Project |
| Web/DB | Web Check, Web Routes, DB Check, DB Plan, DB Inspect |
| Help | Show Version, Open Documentation, Open Releases |

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `zepa.path` | `zepa` | Binary name on PATH, or absolute path |
| `zepa.lsp.enabled` | `true` | Start `zepa lsp`; off = fallback providers |
| `zepa.check.onSave` | `false` | `zepa check --json` on save → Problems panel |
| `zepa.codeLens.enabled` | `true` | Run file / Run test CodeLens |
| `zepa.trace.server` | `off` | LSP tracing: `off`, `messages`, `verbose` |

Legacy `zap.path` / `zap.lsp.enabled` / `zap.check.onSave` settings and
`zap.toml` workspaces are still read as fallbacks. The Marketplace id is
unchanged (`ArkarYan.zaplang-support`).

## Troubleshooting

- **No LSP diagnostics** — check `zepa --version`, set `zepa.path`, run
  **Zepa: Restart Language Server**. Fallback providers keep working.
- **Binary not found** — install from Releases (command included) or set
  `zepa.path` to the absolute path.

## Known limitations

Zepa has partial B4 evidence (Linux + Windows; macOS pending) and is not yet fully self-hosted (`self_hosted=false`;
shipped CLI is the Rust reference). No step debugger yet — use Run,
Test Explorer, `assert`, and `say`. See the
[feature matrix](https://zepalang-dev.github.io/Zepa-Docs/).

## Links

- Docs (English + Myanmar): <https://zepalang-dev.github.io/Zepa-Docs/>
- Language: <https://github.com/hidecard/zepa> · Org: <https://github.com/ZepaLang-Dev>
- Extension: <https://github.com/ZepaLang-Dev/zepa-vscode-extension>

## License

MIT — see [LICENSE](LICENSE).
