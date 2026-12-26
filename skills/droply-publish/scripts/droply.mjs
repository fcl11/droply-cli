#!/usr/bin/env node
// Droply CLI: put a file or folder online and get a link.
// No dependencies. Needs Node 18 or newer. https://github.com/fcl11/droply-cli

import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";

const VERSION = "0.2.0";
const BASE = (process.env.DROPLY_URL || "https://droply.so").replace(/\/+$/, "");
const AUTH_FILE = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "droply", "auth.json");
const LOGIN_TIMEOUT_MS = 5 * 60_000;
// Files travel base64-encoded in one request, and requests over 100 MB are refused on the way in
const MAX_BYTES = 70 * 1024 * 1024;

const HELP = `droply ${VERSION}: put a file or folder online and get a link

Usage
  droply login                         Sign in with your browser (free account works)
  droply publish <path>                Publish a file or folder, print its link
      --guest                          Zero-signup 1-hour preview link (up to 5 MB, no login)
      --name <name>                    Address: <name>.droply.page. If you already have a
                                       project with this name, it is updated instead
      --password <password>            Visitors must enter this password (Plus and up)
  droply update <project> <path>       Replace a project's content. The link stays the same
  droply list                          Your projects and their links
  droply info <project>                One project: link, access, views
  droply set <project>                 Change settings:
      --name <new-name>                Rename (the old link stops working)
      --password <password>            Set a password
      --public                         Remove the password
      --hide | --show                  Ask search engines not to list it, or allow it again
  droply delete <project>              Move a project to the trash (restorable for 7 days)
  droply logout                        Forget the saved sign-in on this machine

  <project> is a name (spring-menu), a link or an id.
  Add --json to any command for machine-readable output.

Without a browser (CI, servers)
  Set DROPLY_API_KEY to an API key from your Droply dashboard (Account > Developer).

Docs: https://docs.droply.so`;

class Fail extends Error {}
const fail = (message) => { throw new Fail(message); };

// ── Arguments ─────────────────────────────────────────────
const VALUE_FLAGS = new Set(["name", "password"]);
const SWITCHES = new Set(["json", "guest", "public", "hide", "show", "no-browser", "help", "version"]);

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h") flags.help = true;
    else if (a === "-v") flags.version = true;
    else if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const key = eq < 0 ? a.slice(2) : a.slice(2, eq);
      if (VALUE_FLAGS.has(key)) {
        const value = eq < 0 ? argv[++i] : a.slice(eq + 1);
        if (value === undefined) fail(`--${key} needs a value`);
        flags[key] = value;
      } else if (SWITCHES.has(key)) flags[key] = true;
      else fail(`Unknown option: ${a}. Run droply --help`);
    } else rest.push(a);
  }
  return { flags, rest };
}

// ── Sign-in ───────────────────────────────────────────────
const apiKey = () => process.env.DROPLY_API_KEY?.trim() || "";

async function readAuth() {
  try { return JSON.parse(await fs.readFile(AUTH_FILE, "utf8")); } catch { return null; }
}

async function writeAuth(auth) {
  await fs.mkdir(path.dirname(AUTH_FILE), { recursive: true, mode: 0o700 });
  await fs.writeFile(AUTH_FILE, JSON.stringify(auth, null, 2), { mode: 0o600 });
  await fs.chmod(AUTH_FILE, 0o600).catch(() => {});
}

async function tokenRequest(params) {
  const res = await fetch(`${BASE}/api/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const data = await res.json().catch(() => ({}));
  return res.ok && data.access_token ? data : { error: data.error_description || data.error || `HTTP ${res.status}` };
}

const withTokens = (auth, t) => ({
  ...auth,
  access_token: t.access_token,
  refresh_token: t.refresh_token,
  expires_at: Date.now() + (t.expires_in || 3600) * 1000,
});

/** The token to send: the API key if one is set, otherwise the saved sign-in (refreshed when it's about to expire). */
async function accessToken(forceRefresh = false) {
  if (apiKey()) return apiKey();
  const auth = await readAuth();
  if (!auth?.refresh_token || auth.base !== BASE) fail("Not signed in. Run: droply login");
  if (!forceRefresh && auth.expires_at - Date.now() > 60_000) return auth.access_token;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: auth.refresh_token, client_id: auth.client_id });
  if (t.error) fail("Your sign-in expired. Run: droply login");
  await writeAuth(withTokens(auth, t));
  return t.access_token;
}

function openBrowser(url) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]]
    : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
    : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch { /* no browser here: the link is printed too */ }
}

const callbackPage = (title, text) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<body style="font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#14201a;background:#f6f8f6">
<div style="text-align:center;padding:24px"><h1 style="font-size:22px;margin:0 0 8px">${title}</h1><p style="margin:0;color:#5f6b62">${text}</p></div>`;

async function login(_rest, flags) {
  const state = randomBytes(16).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  let finish;
  const answered = new Promise((resolve) => { finish = resolve; });
  const server = createServer((req, res) => {
    const u = new URL(req.url || "/", "http://127.0.0.1");
    if (u.pathname !== "/callback") { res.writeHead(404).end(); return; }
    const ok = !!u.searchParams.get("code") && u.searchParams.get("state") === state;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(ok
      ? callbackPage("Signed in to Droply", "You can close this tab and go back to your terminal.")
      : callbackPage("Sign-in didn't complete", "Go back to your terminal and run droply login again."));
    finish(u.searchParams);
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const redirectUri = `http://127.0.0.1:${server.address().port}/callback`;

  let rl;
  let timer;
  try {
    const reg = await fetch(`${BASE}/api/oauth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "Droply CLI", redirect_uris: [redirectUri] }),
    });
    const client = await reg.json().catch(() => ({}));
    if (!reg.ok || !client.client_id) fail(`Couldn't start sign-in: ${client.error_description || `HTTP ${reg.status}`}`);

    const url = `${BASE}/oauth/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: client.client_id,
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      scope: "droply",
      resource: `${BASE}/mcp`,
    })}`;

    console.log(`Open this link to sign in to Droply:\n\n  ${url}\n`);
    if (!flags["no-browser"]) openBrowser(url);
    if (process.stdin.isTTY) {
      console.log("Waiting for you to click Allow. If the browser is on another machine, copy the\naddress it ends up on (it starts with http://127.0.0.1) and paste it here.\n");
      rl = readline.createInterface({ input: process.stdin });
      rl.on("line", (line) => {
        try {
          const pasted = new URL(line.trim()).searchParams;
          if (pasted.get("code") || pasted.get("error")) finish(pasted);
        } catch { /* not an address: keep waiting */ }
      });
    } else {
      console.log("Waiting for you to click Allow…");
    }

    const params = await Promise.race([
      answered,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Fail("Timed out waiting for sign-in. Run droply login again.")), LOGIN_TIMEOUT_MS); }),
    ]);
    if (params.get("error")) fail("Sign-in was cancelled.");
    if (!params.get("code") || params.get("state") !== state) fail("Sign-in didn't complete. Run droply login again.");

    const t = await tokenRequest({
      grant_type: "authorization_code",
      code: params.get("code"),
      client_id: client.client_id,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    });
    if (t.error) fail(`Sign-in failed: ${t.error}`);
    await writeAuth(withTokens({ base: BASE, client_id: client.client_id }, t));
    return { text: "Signed in. Try: droply publish ./my-folder", data: { signedIn: true } };
  } finally {
    clearTimeout(timer);
    rl?.close();
    server.close();
    server.closeAllConnections?.();
  }
}

async function logout() {
  await fs.rm(AUTH_FILE, { force: true });
  return { text: "Signed out on this machine. To disconnect everywhere: Droply dashboard > Account > Disconnect all AI apps.", data: { signedIn: false } };
}

// ── Calling Droply ────────────────────────────────────────
/** Calls one of Droply's tools (the same ones its MCP connector offers) and returns its text and data. */
async function call(tool, args = {}) {
  const send = async (token) => fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
  });
  let res = await send(await accessToken());
  if (res.status === 401 && !apiKey()) res = await send(await accessToken(true));
  if (res.status === 401) fail(apiKey() ? "Droply didn't accept DROPLY_API_KEY. Check it in the dashboard under Account > Developer." : "Your sign-in expired. Run: droply login");
  if (res.status === 413) fail("That's too large to send in one go. Publish a smaller folder, or upload it at https://droply.so");
  const msg = await res.json().catch(() => null);
  if (!msg) fail(`Droply returned an unexpected response (HTTP ${res.status}). Try again in a moment.`);
  if (msg.error) fail(msg.error.message || "Request failed");
  const text = (msg.result?.content || []).map((c) => c.text).filter(Boolean).join("\n");
  // Errors name the connector's tools; say the matching command instead
  if (msg.result?.isError) fail((text || "Request failed").replace(/\bupdate_project\b/g, "droply update").replace(/\blist_projects\b/g, "droply list"));
  return { text, data: msg.result?.structuredContent || {} };
}

// ── Files ─────────────────────────────────────────────────
const SKIP_DIRS = new Set(["node_modules"]);

/** The files to send for a path: the file itself, or everything in the folder except dotfiles and node_modules. */
async function readFiles(target) {
  if (!target) fail("Say what to publish: a file or a folder. Example: droply publish ./site");
  const stat = await fs.stat(target).catch(() => null);
  if (!stat) fail(`No such file or folder: ${target}`);
  const found = [];
  if (stat.isFile()) found.push({ path: path.basename(target), abs: target, size: stat.size });
  else {
    const walk = async (dir, prefix) => {
      const entries = (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
      for (const e of entries) {
        if (e.name.startsWith(".") || SKIP_DIRS.has(e.name)) continue;
        if (e.isDirectory()) await walk(path.join(dir, e.name), `${prefix}${e.name}/`);
        else if (e.isFile()) found.push({ path: prefix + e.name, abs: path.join(dir, e.name), size: (await fs.stat(path.join(dir, e.name))).size });
      }
    };
    await walk(target, "");
    if (!found.length) fail(`Nothing to publish in ${target}`);
  }
  const total = found.reduce((sum, f) => sum + f.size, 0);
  if (total > MAX_BYTES) fail(`${target} is ${Math.round(total / 1024 / 1024)} MB. This tool sends up to 70 MB at a time; upload larger projects at https://droply.so`);
  return Promise.all(found.map(async (f) => ({ path: f.path, content: (await fs.readFile(f.abs)).toString("base64"), encoding: "base64" })));
}

async function callGuest(files) {
  const res = await fetch(`${BASE}/mcp/guest`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish", arguments: { files } } }),
  });
  if (res.status === 413) fail("That's too large for a guest link (max 5 MB). Sign in with droply login for larger uploads.");
  const msg = await res.json().catch(() => null);
  if (!msg) fail(`Droply returned an unexpected response (HTTP ${res.status}). Try again in a moment.`);
  if (msg.error) fail(msg.error.message || "Guest publish failed");
  const text = (msg.result?.content || []).map((c) => c.text).filter(Boolean).join("\n");
  if (msg.result?.isError) fail(text || "Guest publish failed");
  return { text, data: msg.result?.structuredContent || {} };
}

// ── Commands ──────────────────────────────────────────────
async function publish([target], flags) {
  const files = await readFiles(target);
  if (flags.guest) {
    if (flags.name || flags.password) fail("--guest links use a random address and don't take --name or --password. Run droply login to use those.");
    return callGuest(files);
  }
  const name = flags.name?.toLowerCase();
  if (name) {
    const { data } = await call("list_projects");
    if ((data.projects || []).some((p) => p.name === name)) {
      const updated = await call("update_project", { project: name, files });
      if (!flags.password) return updated;
      const secured = await call("update_project_settings", { project: name, password: flags.password });
      return { text: `${updated.text} (password protected)`, data: secured.data };
    }
  }
  return call("publish", { files, ...(name ? { name } : {}), ...(flags.password ? { password: flags.password } : {}) });
}

async function update([project, target]) {
  if (!project || !target) fail("Usage: droply update <project> <path>");
  return call("update_project", { project, files: await readFiles(target) });
}

const list = () => call("list_projects");

async function info([project]) {
  if (!project) fail("Usage: droply info <project>");
  const r = await call("get_project", { project });
  const files = r.data.project?.files || [];
  return { text: [r.text, ...files.map((f) => `  ${f.name}`)].join("\n"), data: r.data };
}

async function set([project], flags) {
  if (!project) fail("Usage: droply set <project> [--name new-name] [--password secret | --public] [--hide | --show]");
  if (flags.password && flags.public) fail("Use --password or --public, not both");
  if (flags.hide && flags.show) fail("Use --hide or --show, not both");
  const changes = {
    ...(flags.name ? { name: flags.name.toLowerCase() } : {}),
    ...(flags.password ? { password: flags.password } : flags.public ? { password: null } : {}),
    ...(flags.hide ? { hide_from_search: true } : flags.show ? { hide_from_search: false } : {}),
  };
  if (!Object.keys(changes).length) fail("Nothing to change. Use --name, --password, --public, --hide or --show");
  return call("update_project_settings", { project, ...changes });
}

async function remove([project]) {
  if (!project) fail("Usage: droply delete <project>");
  return call("delete_project", { project });
}

const COMMANDS = { login, logout, publish, deploy: publish, update, list, ls: list, info, set, delete: remove, rm: remove };

async function main() {
  const { flags, rest } = parseArgs(process.argv.slice(2));
  if (flags.version) return console.log(VERSION);
  const [command, ...args] = rest;
  if (flags.help || !command || command === "help") return console.log(HELP);
  const run = COMMANDS[command];
  if (!run) fail(`Unknown command: ${command}. Run droply --help`);
  const result = await run(args, flags);
  console.log(flags.json ? JSON.stringify(result.data.project ?? result.data, null, 2) : result.text);
}

main().catch((e) => {
  const offline = e?.cause?.code || (e instanceof TypeError && /fetch failed/i.test(e.message));
  console.error(e instanceof Fail ? e.message : offline ? `Couldn't reach ${BASE}. Check your connection and try again.` : `Unexpected error: ${e?.message || e}`);
  process.exitCode = 1;
});
