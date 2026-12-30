// ZepaLang for VS Code — full language support for Zepa (.zp) v2.13+.
// Primary: `zepa lsp` (diagnostics, completion, signature help, hover,
// definition, references, highlight, rename, symbols, code actions,
// formatting). Fallback providers keep the editor usable without the
// binary and stand down while LSP is running.
import * as vscode from "vscode";
import { spawn } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
  TransportKind,
} from "vscode-languageclient/node";

let client: LanguageClient | undefined;
let lspRunning = false;
let output: vscode.OutputChannel;
let statusBar: vscode.StatusBarItem;
let diagnostics: vscode.DiagnosticCollection;

export const KEYWORDS: Record<string, string> = {
  let: "Declare a local binding", fn: "Declare a function",
  async: "Declare an asynchronous function (`async fn`)",
  await: "Await a Future value", if: "Start a conditional",
  elif: "Else-if branch", else: "Alternative branch",
  for: "Loop over a collection (`for item in items:`)",
  in: "Iterate over a collection", while: "Loop while a condition holds",
  break: "Exit the current loop", continue: "Skip to the next iteration",
  return: "Return a value from a function",
  say: "Print a value (statement: `say value`)",
  class: "Declare a class", trait: "Declare a reusable behavior contract",
  interface: "Declare a required-method contract",
  with: "Compose traits into a class",
  implements: "Declare interface conformance",
  use: "Select a trait-provided method explicitly",
  module: "Declare a module", import: "Import a module or registry package",
  export: "Export a declaration from a module", try: "Start error handling",
  except: "Handle an error (`except err:`)", catch: "Handle an error (`catch err:`)",
  raise: "Raise an error", and: "Logical and", or: "Logical or",
  not: "Logical not", true: "Boolean true", false: "Boolean false",
  none: "No value", self: "The current instance inside a method",
  public: "Public member",
};

export const BUILTINS: Record<string, string> = {
  len: "len(value) — length of text/list/map", str: "str(value) — convert to text",
  type: "type(value) — type name", memory_stats: "memory_stats()",
  assert: "assert(condition, message)", lower: "lower(text)", trim: "trim(text)",
  split: "split(text, separator)", join: "join(items, separator)",
  contains: "contains(container, item)", replace: "replace(text, from, to)",
  starts_with: "starts_with(text, prefix)", ends_with: "ends_with(text, suffix)",
  char_at: "char_at(text, index)", substring: "substring(text, start, end)",
  codepoints: "codepoints(text)", abs: "abs(number)", min: "min(a, b)",
  max: "max(a, b)", pow: "pow(base, exponent)", sqrt: "sqrt(number)",
  sum: "sum(items)", range: "range(n)", keys: "keys(map) — sorted keys",
  entries: "entries(map)", enumerate: "enumerate(items)", count: "count(items)",
  reverse: "reverse(items)", sort: "sort(items)", append: "append(list, item)",
  read_text: "read_text(path)", write_text: "write_text(path, text)",
  read_lines: "read_lines(path)", write_lines: "write_lines(path, lines)",
  file_metadata: "file_metadata(path)", atomic_write: "atomic_write(path, text)",
  json: "json(value) — encode JSON", from_json: "from_json(text) — decode JSON",
  from_json_typed: "from_json_typed(text, type)", path_join: "path_join(a, b)",
  basename: "basename(path)", dirname: "dirname(path)", now: "now()",
  sleep: "sleep(ms)", utc_now: "utc_now()", duration_parts: "duration_parts(duration)",
  duration_between: "duration_between(start, end)", spawn: "spawn(task)",
  task_join: "task_join(task)", task_is_ready: "task_is_ready(task)",
  task_cancel: "task_cancel(task)", task_join_timeout: "task_join_timeout(task, ms)",
  async_capabilities: "async_capabilities()", log_record: "log_record(level, message)",
  log_json: "log_json(record)", env: "env(name)", has_env: "has_env(name)",
  env_get: "env_get(name, fallback)", config_dir: "config_dir()",
  config_path: "config_path(name)", stdin_read_line: "stdin_read_line()",
  stdin_read_exact: "stdin_read_exact(n)", stdout_write: "stdout_write(text)",
  stdout_flush: "stdout_flush()", url_parse: "url_parse(url)",
  url_encode: "url_encode(text)", url_decode: "url_decode(text)",
  http_get: "http_get(url)", http_request: "http_request(method, url, body)",
  http_serve_once: "http_serve_once(port, handler)", web_serve: "web_serve(port)",
  web_static: "web_static(dir)", web_static_spa: "web_static_spa(dir)",
  web_validate_request: "web_validate_request(request)",
  process_run: "process_run(command, args)",
  db_open: "db_open(path) — SQLite (capability-gated)",
  db_exec: "db_exec(db, sql, params)", db_query: "db_query(db, sql, params)",
  db_close: "db_close(db)", sha256: "sha256(text)",
  hmac_sha256: "hmac_sha256(key, message)",
  hmac_sha256_base64url: "hmac_sha256_base64url(key, message)",
  base64url_encode: "base64url_encode(text)",
  base64url_decode: "base64url_decode(text)",
  constant_time_equals: "constant_time_equals(a, b)",
};

const TYPES = ["int", "float", "bool", "str", "text", "number", "list", "map", "option", "result", "any"];

function setting<T>(key: string, fallback: T): T {
  const cfg = vscode.workspace.getConfiguration("zepa");
  const inspected = cfg.inspect<T>(key);
  const explicit = inspected?.workspaceFolderValue ?? inspected?.workspaceValue ?? inspected?.globalValue;
  if (explicit !== undefined) return explicit;
  const legacy = vscode.workspace.getConfiguration("zap").inspect<T>(key);
  const legacyValue = legacy?.workspaceFolderValue ?? legacy?.workspaceValue ?? legacy?.globalValue;
  return legacyValue ?? cfg.get<T>(key, fallback);
}
function zepaPath(): string { return setting<string>("path", "zepa"); }
function workspaceDir(): string {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? ".";
}
function runZepa(args: string[], cwd?: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(zepaPath(), args, { cwd, shell: false });
    let stdout = ""; let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", (err) => resolve({ code: -1, stdout, stderr: String(err) }));
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });
}
async function runAndShow(args: string[], cwd?: string): Promise<number> {
  const { code, stdout, stderr } = await runZepa(args, cwd);
  output.show(true);
  output.appendLine(`$ zepa ${args.join(" ")}`);
  if (stdout) output.append(stdout.endsWith("\n") ? stdout : stdout + "\n");
  if (stderr) output.append(stderr.endsWith("\n") ? stderr : stderr + "\n");
  output.appendLine(`[exit ${code}]`);
  if (code === -1) {
    const pick = await vscode.window.showErrorMessage(
      `Zepa binary not found (${zepaPath()}). Install Zepa or set zepa.path.`,
      "Open Releases", "Open Settings");
    if (pick === "Open Releases")
      void vscode.env.openExternal(vscode.Uri.parse("https://github.com/hidecard/zepa/releases"));
    if (pick === "Open Settings")
      void vscode.commands.executeCommand("workbench.action.openSettings", "zepa.path");
  }
  return code;
}
function updateStatus(text: string, tooltip: string): void {
  if (!statusBar) return;
  statusBar.text = text; statusBar.tooltip = tooltip; statusBar.show();
}
async function refreshVersionStatus(): Promise<void> {
  const { code, stdout, stderr } = await runZepa(["--version"]);
  const version = (stdout || stderr).trim().split("\n")[0];
  if (code === 0 && version) {
    updateStatus(`$(check) ${version}${lspRunning ? " · LSP" : ""}`,
      `Zepa ${version}${lspRunning ? " — language server running" : " — LSP not running, fallback providers active"}. Click for doctor.`);
  } else {
    updateStatus("$(warning) Zepa: not found", "Zepa binary not found. Click for doctor / install help.");
  }
}
async function startLsp(context: vscode.ExtensionContext): Promise<void> {
  if (!setting<boolean>("lsp.enabled", true)) {
    lspRunning = false;
    output.appendLine("zepa.lsp.enabled is false — fallback providers active.");
    await refreshVersionStatus();
    return;
  }
  const serverOptions: ServerOptions = { command: zepaPath(), args: ["lsp"], transport: TransportKind.stdio };
  const clientOptions: LanguageClientOptions = {
    documentSelector: [
      { scheme: "file", language: "zepa" },
      { scheme: "untitled", language: "zepa" },
    ],
    outputChannel: output,
    synchronize: {
      configurationSection: "zepa",
      fileEvents: [
        vscode.workspace.createFileSystemWatcher("**/*.zp"),
        vscode.workspace.createFileSystemWatcher("**/zepa.toml"),
        vscode.workspace.createFileSystemWatcher("**/zap.toml"),
        vscode.workspace.createFileSystemWatcher("**/zepa.lock"),
      ],
    },
  };
  client = new LanguageClient("zepa", "Zepa Language Server", serverOptions, clientOptions);
  context.subscriptions.push(client);
  try {
    await client.start();
    lspRunning = true;
    output.appendLine("Zepa language server started (diagnostics, completion, signature help, hover, definition, references, highlight, rename, symbols, code actions, formatting).");
  } catch (err) {
    lspRunning = false;
    output.appendLine(`zepa lsp failed to start (${zepaPath()}): ${String(err)}`);
    output.appendLine("Install Zepa or set zepa.path. Fallback providers still work.");
  }
  await refreshVersionStatus();
}

// ---------- Fallback providers (only while LSP is not running) ----------
interface Decl { name: string; kind: string; line: number; character: number; detail: string }
function declarations(doc: vscode.TextDocument): Decl[] {
  const out: Decl[] = [];
  const re = /^(\s*)(async\s+fn|fn|class|trait|interface|module|let|for|catch|except|import)\s+([A-Za-z_][A-Za-z0-9_]*)/;
  for (let i = 0; i < doc.lineCount; i++) {
    const text = doc.lineAt(i).text;
    const m = re.exec(text);
    if (m) out.push({
      name: m[3], kind: m[2].replace(/\s+/g, " "), line: i,
      character: text.indexOf(m[3], m[1].length + m[2].length),
      detail: text.trim().replace(/:$/, ""),
    });
  }
  return out;
}
function wordAt(doc: vscode.TextDocument, pos: vscode.Position): string | undefined {
  const range = doc.getWordRangeAtPosition(pos, /[A-Za-z_][A-Za-z0-9_]*/);
  return range ? doc.getText(range) : undefined;
}
function occurrences(doc: vscode.TextDocument, name: string): vscode.Range[] {
  const ranges: vscode.Range[] = [];
  const re = new RegExp(`\\b${name}\\b`, "g");
  for (let i = 0; i < doc.lineCount; i++) {
    const code = doc.lineAt(i).text.split("#")[0];
    let m: RegExpExecArray | null;
    while ((m = re.exec(code)) !== null)
      ranges.push(new vscode.Range(i, m.index, i, m.index + name.length));
  }
  return ranges;
}
function registerFallbacks(context: vscode.ExtensionContext): void {
  const sel: vscode.DocumentSelector = [
    { language: "zepa", scheme: "file" }, { language: "zepa", scheme: "untitled" }];
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(sel, {
      provideCompletionItems(doc, pos) {
        if (lspRunning) return undefined;
        const member = /\.\s*[A-Za-z_]*$/.test(doc.lineAt(pos.line).text.slice(0, pos.character));
        const items: vscode.CompletionItem[] = [];
        const seen = new Set<string>();
        const add = (label: string, kind: vscode.CompletionItemKind, detail: string, snippet?: string) => {
          if (seen.has(label)) return;
          seen.add(label);
          const item = new vscode.CompletionItem(label, kind);
          item.detail = detail;
          if (snippet) item.insertText = new vscode.SnippetString(snippet);
          items.push(item);
        };
        for (const d of declarations(doc))
          add(d.name, d.kind.includes("fn") ? vscode.CompletionItemKind.Function
            : d.kind === "class" ? vscode.CompletionItemKind.Class
            : d.kind === "module" || d.kind === "import" ? vscode.CompletionItemKind.Module
            : vscode.CompletionItemKind.Variable, d.detail);
        if (!member) {
          for (const [k, v] of Object.entries(KEYWORDS)) add(k, vscode.CompletionItemKind.Keyword, v);
          for (const t of TYPES) add(t, vscode.CompletionItemKind.TypeParameter, "Zepa type");
          for (const [k, v] of Object.entries(BUILTINS))
            add(k, vscode.CompletionItemKind.Function, v, `${k}($0)`);
        }
        return items;
      },
    }, "."),
    vscode.languages.registerHoverProvider(sel, {
      provideHover(doc, pos) {
        if (lspRunning) return undefined;
        const word = wordAt(doc, pos);
        if (!word) return undefined;
        const decl = declarations(doc).find((d) => d.name === word);
        if (decl) return new vscode.Hover(new vscode.MarkdownString("```zepa\n" + decl.detail + "\n```"));
        if (BUILTINS[word]) return new vscode.Hover(new vscode.MarkdownString("```zepa\n" + BUILTINS[word] + "\n```\nZepa builtin"));
        if (KEYWORDS[word]) return new vscode.Hover(new vscode.MarkdownString(`**${word}** — ${KEYWORDS[word]}`));
        return undefined;
      },
    }),
    vscode.languages.registerDefinitionProvider(sel, {
      async provideDefinition(doc, pos) {
        if (lspRunning) return undefined;
        const word = wordAt(doc, pos);
        if (!word || BUILTINS[word] || KEYWORDS[word]) return undefined;
        const local = declarations(doc).find((d) => d.name === word);
        if (local) return new vscode.Location(doc.uri, new vscode.Position(local.line, local.character));
        const files = await vscode.workspace.findFiles("**/*.zp", "**/node_modules/**", 200);
        for (const uri of files) {
          if (uri.toString() === doc.uri.toString()) continue;
          try {
            const other = await vscode.workspace.openTextDocument(uri);
            const found = declarations(other).find((d) => d.name === word);
            if (found) return new vscode.Location(uri, new vscode.Position(found.line, found.character));
          } catch { /* skip */ }
        }
        return undefined;
      },
    }),
    vscode.languages.registerReferenceProvider(sel, {
      provideReferences(doc, pos, ctx) {
        if (lspRunning) return undefined;
        const word = wordAt(doc, pos);
        if (!word) return undefined;
        const decls = declarations(doc).filter((d) => d.name === word);
        return occurrences(doc, word)
          .filter((r) => ctx.includeDeclaration || !decls.some((d) => d.line === r.start.line && d.character === r.start.character))
          .map((r) => new vscode.Location(doc.uri, r));
      },
    }),
    vscode.languages.registerDocumentHighlightProvider(sel, {
      provideDocumentHighlights(doc, pos) {
        if (lspRunning) return undefined;
        const word = wordAt(doc, pos);
        return word ? occurrences(doc, word).map((r) => new vscode.DocumentHighlight(r)) : undefined;
      },
    }),
    vscode.languages.registerRenameProvider(sel, {
      prepareRename(doc, pos) {
        if (lspRunning) throw new Error("LSP rename is active");
        const word = wordAt(doc, pos);
        if (!word || BUILTINS[word] || KEYWORDS[word])
          throw new Error("Built-in names and language keywords cannot be renamed");
        return doc.getWordRangeAtPosition(pos, /[A-Za-z_][A-Za-z0-9_]*/);
      },
      provideRenameEdits(doc, pos, newName) {
        if (lspRunning) return undefined;
        const word = wordAt(doc, pos);
        if (!word) return undefined;
        const edit = new vscode.WorkspaceEdit();
        for (const r of occurrences(doc, word)) edit.replace(doc.uri, r, newName);
        return edit;
      },
    }),
    vscode.languages.registerDocumentSymbolProvider(sel, {
      provideDocumentSymbols(doc) {
        if (lspRunning) return undefined;
        const kindMap: Record<string, vscode.SymbolKind> = {
          fn: vscode.SymbolKind.Function, "async fn": vscode.SymbolKind.Function,
          class: vscode.SymbolKind.Class, trait: vscode.SymbolKind.Interface,
          interface: vscode.SymbolKind.Interface, module: vscode.SymbolKind.Module,
          let: vscode.SymbolKind.Variable, import: vscode.SymbolKind.Module,
        };
        const symbols: vscode.DocumentSymbol[] = [];
        const stack: { indent: number; symbol: vscode.DocumentSymbol }[] = [];
        for (const d of declarations(doc)) {
          if (!kindMap[d.kind]) continue;
          const indent = doc.lineAt(d.line).firstNonWhitespaceCharacterIndex;
          let end = d.line;
          for (let i = d.line + 1; i < doc.lineCount; i++) {
            const t = doc.lineAt(i);
            if (t.text.trim() && t.firstNonWhitespaceCharacterIndex <= indent) break;
            if (t.text.trim()) end = i;
          }
          const symbol = new vscode.DocumentSymbol(d.name, d.kind, kindMap[d.kind],
            new vscode.Range(d.line, 0, end, doc.lineAt(end).text.length),
            new vscode.Range(d.line, d.character, d.line, d.character + d.name.length));
          while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
          if (stack.length) stack[stack.length - 1].symbol.children.push(symbol);
          else symbols.push(symbol);
          stack.push({ indent, symbol });
        }
        return symbols;
      },
    }),
    vscode.languages.registerWorkspaceSymbolProvider({
      async provideWorkspaceSymbols(query) {
        if (lspRunning) return undefined;
        const files = await vscode.workspace.findFiles("**/*.zp", "**/node_modules/**", 200);
        const out: vscode.SymbolInformation[] = [];
        for (const uri of files) {
          try {
            const doc = await vscode.workspace.openTextDocument(uri);
            for (const d of declarations(doc)) {
              if (query && !d.name.toLowerCase().includes(query.toLowerCase())) continue;
              out.push(new vscode.SymbolInformation(d.name,
                d.kind.includes("fn") ? vscode.SymbolKind.Function
                  : d.kind === "class" ? vscode.SymbolKind.Class : vscode.SymbolKind.Variable,
                d.kind, new vscode.Location(uri, new vscode.Position(d.line, d.character))));
            }
          } catch { /* skip */ }
        }
        return out;
      },
    }),
    vscode.languages.registerFoldingRangeProvider(sel, {
      provideFoldingRanges(doc) {
        const ranges: vscode.FoldingRange[] = [];
        for (let i = 0; i < doc.lineCount; i++) {
          const line = doc.lineAt(i);
          if (!line.text.trim() || !/:\s*(#.*)?$/.test(line.text)) continue;
          const indent = line.firstNonWhitespaceCharacterIndex;
          let end = i;
          for (let j = i + 1; j < doc.lineCount; j++) {
            const t = doc.lineAt(j);
            if (t.text.trim() && t.firstNonWhitespaceCharacterIndex <= indent) break;
            if (t.text.trim()) end = j;
          }
          if (end > i) ranges.push(new vscode.FoldingRange(i, end));
        }
        return ranges;
      },
    }),
    vscode.languages.registerSignatureHelpProvider(sel, {
      provideSignatureHelp(doc, pos) {
        if (lspRunning) return undefined;
        const before = doc.getText(new vscode.Range(Math.max(0, pos.line - 5), 0, pos.line, pos.character));
        const m = /([A-Za-z_][A-Za-z0-9_]*)\s*\(([^()]*)$/.exec(before);
        if (!m) return undefined;
        const decl = declarations(doc).find((d) => d.name === m[1]);
        const label = decl ? decl.detail : BUILTINS[m[1]];
        if (!label) return undefined;
        const help = new vscode.SignatureHelp();
        const sig = new vscode.SignatureInformation(label);
        const params = /\(([^)]*)\)/.exec(label)?.[1]?.split(",").map((p) => p.trim()).filter(Boolean) ?? [];
        sig.parameters = params.map((p) => new vscode.ParameterInformation(p));
        help.signatures = [sig];
        help.activeSignature = 0;
        help.activeParameter = Math.min((m[2].match(/,/g) ?? []).length, Math.max(0, params.length - 1));
        return help;
      },
    }, "(", ","),
    vscode.languages.registerDocumentFormattingEditProvider(sel, {
      async provideDocumentFormattingEdits(doc) {
        if (lspRunning) return undefined;
        const tmp = path.join(os.tmpdir(), `zepa-fmt-${process.pid}-${Date.now()}.zp`);
        try {
          await fs.promises.writeFile(tmp, doc.getText(), "utf8");
          const { code } = await runZepa(["fmt", tmp]);
          if (code !== 0) return undefined;
          const formatted = await fs.promises.readFile(tmp, "utf8");
          if (formatted === doc.getText()) return [];
          return [vscode.TextEdit.replace(new vscode.Range(0, 0, doc.lineCount, 0), formatted)];
        } catch { return undefined; }
        finally { void fs.promises.unlink(tmp).catch(() => undefined); }
      },
    }),
    vscode.languages.registerCodeLensProvider(sel, {
      provideCodeLenses(doc) {
        if (!setting<boolean>("codeLens.enabled", true)) return [];
        const lenses: vscode.CodeLens[] = [
          new vscode.CodeLens(new vscode.Range(0, 0, 0, 0),
            { title: "$(play) Run file", command: "zepa.runFile" }),
        ];
        for (const d of declarations(doc))
          if (d.kind.includes("fn") && d.name.startsWith("test_"))
            lenses.push(new vscode.CodeLens(new vscode.Range(d.line, 0, d.line, 0),
              { title: "$(beaker) Run test", command: "zepa.testOne", arguments: [d.name] }));
        return lenses;
      },
    }),
  );
}

// ---------- Check diagnostics (Problems panel) ----------
async function checkAndPublish(target: string, uri?: vscode.Uri): Promise<number> {
  const { code, stdout, stderr } = await runZepa(["check", "--json", target]);
  output.appendLine(stdout || stderr);
  try {
    const parsed = JSON.parse(stdout) as { diagnostics?: Array<Record<string, unknown>> };
    const byFile = new Map<string, vscode.Diagnostic[]>();
    for (const d of parsed.diagnostics ?? []) {
      const file = String(d.file ?? target);
      const line = Math.max(0, Number(d.line ?? 1) - 1);
      const col = Math.max(0, Number(d.column ?? 1) - 1);
      const diag = new vscode.Diagnostic(
        new vscode.Range(line, col, line, col + 1),
        String(d.message ?? "Zepa diagnostic"),
        String(d.severity ?? "error") === "warning"
          ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error);
      diag.source = "zepa check";
      if (d.code) diag.code = String(d.code);
      const list = byFile.get(file) ?? [];
      list.push(diag);
      byFile.set(file, list);
    }
    if (uri && byFile.size === 0) diagnostics.set(uri, []);
    for (const [file, list] of byFile) diagnostics.set(vscode.Uri.file(file), list);
  } catch { /* non-JSON output stays in output channel */ }
  return code;
}

// ---------- Tasks + Test Explorer ----------
function registerTasksAndTests(context: vscode.ExtensionContext): void {
  const taskDefs: Array<[string, string[]]> = [
    ["build", ["build", "${workspaceFolder}"]],
    ["check", ["check", "${workspaceFolder}"]],
    ["test", ["test", "${workspaceFolder}"]],
    ["lint", ["lint", "${workspaceFolder}"]],
    ["run current file", ["run", "${file}"]],
  ];
  context.subscriptions.push(
    vscode.tasks.registerTaskProvider("zepa", {
      provideTasks() {
        return taskDefs.map(([name, args]) => {
          const task = new vscode.Task({ type: "zepa", task: name },
            vscode.TaskScope.Workspace, name, "zepa",
            new vscode.ShellExecution(zepaPath(), args), "$zepa");
          task.group = name === "build" ? vscode.TaskGroup.Build
            : name === "test" ? vscode.TaskGroup.Test : undefined;
          return task;
        });
      },
      resolveTask(task) { return task; },
    }),
  );
  const controller = vscode.tests.createTestController("zepa", "Zepa Tests");
  context.subscriptions.push(controller);
  const discover = async (): Promise<void> => {
    controller.items.replace([]);
    const files = await vscode.workspace.findFiles("**/*.zp", "**/node_modules/**", 200);
    for (const uri of files) {
      try {
        const doc = await vscode.workspace.openTextDocument(uri);
        const tests = declarations(doc).filter((d) => d.kind.includes("fn") && d.name.startsWith("test_"));
        if (!tests.length) continue;
        const fileItem = controller.createTestItem(uri.toString(), path.basename(uri.fsPath), uri);
        for (const t of tests) {
          const item = controller.createTestItem(`${uri.toString()}#${t.name}`, t.name, uri);
          item.range = new vscode.Range(t.line, t.character, t.line, t.character + t.name.length);
          fileItem.children.add(item);
        }
        controller.items.add(fileItem);
      } catch { /* skip */ }
    }
  };
  controller.refreshHandler = discover;
  controller.createRunProfile("Run", vscode.TestRunProfileKind.Run, async (request, token) => {
    const run = controller.createTestRun(request);
    const queue: vscode.TestItem[] = [];
    const collect = (item: vscode.TestItem) => {
      if (item.children.size === 0) queue.push(item);
      else item.children.forEach(collect);
    };
    if (request.include) request.include.forEach(collect);
    else controller.items.forEach(collect);
    for (const item of queue) {
      if (token.isCancellationRequested) { run.skipped(item); continue; }
      run.started(item);
      const { code, stdout, stderr } = await runZepa(
        ["test", workspaceDir(), "--filter", item.label, "--json"]);
      run.appendOutput((stdout + stderr).replace(/\n/g, "\r\n"));
      if (code === 0) run.passed(item);
      else run.failed(item, new vscode.TestMessage(`zepa test --filter ${item.label} exited ${code}`));
    }
    run.end();
  }, true);
  void discover();
}

// ---------- Activation ----------
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  output = vscode.window.createOutputChannel("Zepa");
  diagnostics = vscode.languages.createDiagnosticCollection("zepa");
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 90);
  statusBar.command = "zepa.doctor";
  context.subscriptions.push(output, diagnostics, statusBar);
  updateStatus("$(sync~spin) Zepa", "Starting Zepa language support…");
  registerFallbacks(context);
  registerTasksAndTests(context);
  await startLsp(context);

  const cmd = (id: string, fn: (...args: never[]) => unknown) =>
    vscode.commands.registerCommand(id, fn as (...args: unknown[]) => unknown);
  const ws = (args: string[]) => runAndShow(args, workspaceDir());
  const activeFile = async (): Promise<string | undefined> => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return undefined;
    await editor.document.save();
    return editor.document.uri.fsPath;
  };

  context.subscriptions.push(
    cmd("zepa.runFile", async () => { const f = await activeFile(); if (f) await runAndShow(["run", f]); }),
    cmd("zepa.runInTerminal", async () => {
      const f = await activeFile(); if (!f) return;
      const term = vscode.window.createTerminal("Zepa");
      term.show(); term.sendText(`${zepaPath()} run "${f}"`);
    }),
    cmd("zepa.checkWorkspace", async () => {
      const code = await checkAndPublish(workspaceDir());
      output.show(true);
      void vscode.window.showInformationMessage(
        code === 0 ? "Zepa check: ok" : "Zepa check: problems found (Problems panel / Zepa output)");
    }),
    cmd("zepa.checkFile", async () => {
      const editor = vscode.window.activeTextEditor; if (!editor) return;
      await editor.document.save();
      const code = await checkAndPublish(editor.document.uri.fsPath, editor.document.uri);
      void vscode.window.showInformationMessage(
        code === 0 ? "Zepa check: ok" : "Zepa check: problems found (Problems panel)");
    }),
    cmd("zepa.fmtFile", async () => {
      if (!vscode.window.activeTextEditor) return;
      await vscode.commands.executeCommand("editor.action.formatDocument");
    }),
    cmd("zepa.lintFile", async () => { const f = await activeFile(); if (f) await runAndShow(["lint", "--json", f]); }),
    cmd("zepa.doctor", async () => {
      const code = await runAndShow(["doctor", "--json"], workspaceDir());
      if (code !== 0) await runAndShow(["--version"]);
      await refreshVersionStatus();
    }),
    cmd("zepa.restartLsp", async () => {
      if (client) await client.stop().catch(() => undefined);
      client = undefined; lspRunning = false;
      await startLsp(context);
      void vscode.window.showInformationMessage(
        lspRunning ? "Zepa language server restarted"
          : "Zepa language server not running — fallback providers active");
    }),
    cmd("zepa.testWorkspace", () => ws(["test", workspaceDir()])),
    cmd("zepa.testOne", (name?: string) => ws(["test", workspaceDir(), "--filter", String(name ?? ""), "--json"])),
    cmd("zepa.lintWorkspace", () => ws(["lint", workspaceDir()])),
    cmd("zepa.buildWorkspace", () => ws(["build", workspaceDir()])),
    cmd("zepa.showVersion", () => runAndShow(["--version"])),
    cmd("zepa.searchPackages", async () => {
      const q = await vscode.window.showInputBox({ prompt: "Search Zepa packages" });
      if (q !== undefined) await runAndShow(["search", q]);
    }),
    cmd("zepa.packageInfo", async () => {
      const q = await vscode.window.showInputBox({ prompt: "Package name" });
      if (q) await runAndShow(["info", q]);
    }),
    cmd("zepa.addPackage", async () => {
      const q = await vscode.window.showInputBox({ prompt: "Add package (name[@version])" });
      if (q) await ws(["add", q, workspaceDir(), "--yes"]);
    }),
    cmd("zepa.removePackage", async () => {
      const q = await vscode.window.showInputBox({ prompt: "Remove package" });
      if (q) await ws(["remove", q, workspaceDir()]);
    }),
    cmd("zepa.installDeps", () => ws(["install", workspaceDir()])),
    cmd("zepa.updateDeps", () => ws(["update", workspaceDir()])),
    cmd("zepa.pkgOutdated", () => ws(["pkg", "outdated", workspaceDir()])),
    cmd("zepa.pkgDoctor", () => runAndShow(["pkg", "doctor", workspaceDir()])),
    cmd("zepa.lockDeps", () => ws(["lock", workspaceDir()])),
    cmd("zepa.cleanWorkspace", () => ws(["clean", workspaceDir()])),
    cmd("zepa.publishDryRun", () => ws(["publish", "--dry-run", workspaceDir()])),
    cmd("zepa.newProject", async () => {
      const name = await vscode.window.showInputBox({ prompt: "New Zepa project name" });
      if (!name) return;
      const template = await vscode.window.showQuickPick(
        ["hello", "cli", "api", "library"], { placeHolder: "Template" });
      if (template) await runAndShow(["new", name, "--template", template], workspaceDir());
    }),
    cmd("zepa.initProject", async () => {
      const name = await vscode.window.showInputBox({ prompt: "Init Zepa project directory" });
      if (name) await runAndShow(["init", name], workspaceDir());
    }),
    cmd("zepa.devServer", async () => {
      const term = vscode.window.createTerminal({ name: "Zepa Dev", cwd: workspaceDir() });
      term.show(); term.sendText(`${zepaPath()} dev "${workspaceDir()}"`);
    }),
    cmd("zepa.webCheck", () => ws(["web", "check", workspaceDir()])),
    cmd("zepa.webRoutes", () => ws(["web", "routes", workspaceDir(), "--json"])),
    cmd("zepa.dbCheck", () => ws(["db", "check", workspaceDir()])),
    cmd("zepa.dbPlan", () => ws(["db", "plan", workspaceDir(), "--json"])),
    cmd("zepa.dbInspect", () => ws(["db", "inspect", workspaceDir(), "--json"])),
    cmd("zepa.asyncCheck", () => runAndShow(["async-check"])),
    cmd("zepa.conformance", () => ws(["conformance", workspaceDir()])),
    cmd("zepa.bootstrapStatus", () => runAndShow(["bootstrap", "status"])),
    cmd("zepa.openDocs", () =>
      vscode.env.openExternal(vscode.Uri.parse("https://zepalang-dev.github.io/Zepa-Docs/site/index.html"))),
    cmd("zepa.openReleases", () =>
      vscode.env.openExternal(vscode.Uri.parse("https://github.com/hidecard/zepa/releases"))),
    vscode.workspace.onDidSaveTextDocument(async (doc) => {
      if (doc.languageId !== "zepa") return;
      if (!setting<boolean>("check.onSave", false)) return;
      await checkAndPublish(doc.uri.fsPath, doc.uri);
    }),
    vscode.workspace.onDidChangeConfiguration(async (e) => {
      if (e.affectsConfiguration("zepa.path") || e.affectsConfiguration("zepa.lsp.enabled")) {
        if (client) await client.stop().catch(() => undefined);
        client = undefined; lspRunning = false;
        await startLsp(context);
      }
    }),
  );
}
export async function deactivate(): Promise<void> {
  lspRunning = false;
  if (client) await client.stop().catch(() => undefined);
}
