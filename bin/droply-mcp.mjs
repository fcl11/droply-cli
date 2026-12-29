#!/usr/bin/env node
// droply-mcp: zero-dependency stdio MCP server for Claude Desktop, Cursor, Windsurf, Cline, and CLI agents.
// Bridges local stdio JSON-RPC 2.0 to droply.so/mcp (authenticated via DROPLY_API_KEY) or droply.so/mcp/guest (zero-signup 1-hour preview).
import { promises as fs } from "node:fs";
import path from "node:path";
import readline from "node:readline";

const VERSION = "0.4.0";
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const BASE = (process.env.DROPLY_URL || "https://droply.so").replace(/\/+$/, "");
const API_KEY = (process.env.DROPLY_API_KEY || "").trim();

const TOOLS = [
  {
    name: "publish_html",
    description: "Publish an HTML string (or Markdown/CSV/SVG text file) directly to a live HTTPS droply.page link. Uses your DROPLY_API_KEY if set; otherwise publishes a zero-signup 1-hour preview link via droply.so/mcp/guest with a free claim link.",
    inputSchema: {
      type: "object",
      required: ["html"],
      properties: {
        html: { type: "string", description: "Full HTML page (or text file contents) to publish." },
        filename: { type: "string", description: "Optional filename, default index.html." },
        slug: { type: "string", description: "Optional address slug (used when DROPLY_API_KEY is set)." },
      },
    },
  },
  {
    name: "publish_file",
    description: "Read a local file and publish it to a live HTTPS droply.page link. Uses DROPLY_API_KEY if set; otherwise publishes a zero-signup 1-hour preview link via droply.so/mcp/guest.",
    inputSchema: {
      type: "object",
      required: ["filePath"],
      properties: {
        filePath: { type: "string", description: "Path to the local file to publish." },
        slug: { type: "string", description: "Optional address slug (used when DROPLY_API_KEY is set)." },
      },
    },
  },
  {
    name: "list_projects",
    description: "List your droply.so projects (requires DROPLY_API_KEY env var).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "update_project",
    description: "Replace an existing droply.so project's HTML content while keeping its link (requires DROPLY_API_KEY env var).",
    inputSchema: {
      type: "object",
      required: ["project", "html"],
      properties: {
        project: { type: "string", description: "Project name (slug), URL, or ID." },
        html: { type: "string", description: "Updated HTML content." },
        filename: { type: "string", description: "Optional filename, default index.html." },
      },
    },
  },
  {
    name: "check_name",
    description: "Check whether a droply.page address is available before publishing (requires DROPLY_API_KEY env var).",
    inputSchema: {
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", description: "Desired address without .droply.page." },
      },
    },
  },
  {
    name: "get_project_files",
    description: "Read text source files of an existing droply.so project before editing it (requires DROPLY_API_KEY env var).",
    inputSchema: {
      type: "object",
      required: ["project"],
      properties: {
        project: { type: "string", description: "Project name (slug), URL, or ID." },
        path: { type: "string", description: "Optional single file path to read." },
      },
    },
  },
  {
    name: "get_stats",
    description: "Get views, trend, visitors, referrers, countries, and mobile share for a droply.so project (requires DROPLY_API_KEY env var).",
    inputSchema: {
      type: "object",
      required: ["project"],
      properties: {
        project: { type: "string", description: "Project name (slug), URL, or ID." },
        days: { type: "integer", description: "Days back (1-90, default 14)." },
      },
    },
  },
  {
    name: "publish_form",
    description: "Build and publish an interactive form to a live droply.page link (requires DROPLY_API_KEY env var).",
    inputSchema: {
      type: "object",
      required: ["form"],
      properties: {
        form: { type: "object", description: "Form specification with title, fields, layout (classic or cards), and optional logic." },
        name: { type: "string", description: "Optional address slug." },
        password: { type: "string", description: "Optional password." },
      },
    },
  },
  {
    name: "get_responses",
    description: "Read submitted responses from a droply.so form (requires DROPLY_API_KEY env var).",
    inputSchema: {
      type: "object",
      required: ["project"],
      properties: {
        project: { type: "string", description: "Project name (slug), URL, or ID." },
        since: { type: "string", description: "Optional ISO timestamp: only answers sent after it." },
        limit: { type: "integer", description: "Maximum recent answers (1-200, default 50)." },
      },
    },
  },
];

const textResult = (msg, isError = false, structured) => ({
  content: [{ type: "text", text: msg }],
  ...(structured ? { structuredContent: structured } : {}),
  ...(isError ? { isError: true } : {}),
});

async function callRemoteMcp(endpoint, toolName, args, authKey) {
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  if (authKey) headers.Authorization = `Bearer ${authKey}`;
  const res = await fetch(`${BASE}${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name: toolName, arguments: args },
    }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    return textResult(`droply HTTP ${res.status}: failed to reach ${BASE}${endpoint}`, true);
  }
  if (json.error) {
    return textResult(json.error.message || "droply MCP error", true);
  }
  return json.result || textResult("Empty response from droply", true);
}

async function handleToolCall(name, args = {}) {
  if (name === "publish_html") {
    const content = typeof args.html === "string" ? args.html : "";
    if (!content.trim()) return textResult("html is required.", true);
    const filename = typeof args.filename === "string" && args.filename.trim() ? args.filename.trim() : "index.html";
    if (API_KEY) {
      return callRemoteMcp("/mcp", "publish", { content, filename, ...(args.slug ? { name: String(args.slug) } : {}) }, API_KEY);
    }
    return callRemoteMcp("/mcp/guest", "publish", { content, filename }, "");
  }

  if (name === "publish_file") {
    const rawPath = typeof args.filePath === "string" ? args.filePath.trim() : "";
    if (!rawPath) return textResult("filePath is required.", true);
    const resolved = path.resolve(rawPath);
    let buf;
    try {
      buf = await fs.readFile(resolved);
    } catch (e) {
      return textResult(`Could not read file ${resolved}: ${e.message}`, true);
    }
    const filename = path.basename(resolved);
    const isText = /\.(html?|css|js|mjs|json|md|txt|csv|svg|xml)$/i.test(filename);
    const payload = isText
      ? { content: buf.toString("utf8"), filename }
      : { files: [{ path: filename, contentBase64: buf.toString("base64") }] };
    if (API_KEY) {
      return callRemoteMcp("/mcp", "publish", { ...payload, ...(args.slug ? { name: String(args.slug) } : {}) }, API_KEY);
    }
    return callRemoteMcp("/mcp/guest", "publish", payload, "");
  }

  if (name === "list_projects") {
    if (!API_KEY) {
      return textResult("Set DROPLY_API_KEY (from droply.so/manage > Account > Developer) to list your saved projects.", true);
    }
    return callRemoteMcp("/mcp", "list_projects", {}, API_KEY);
  }

  if (name === "update_project") {
    if (!API_KEY) {
      return textResult("Set DROPLY_API_KEY (from droply.so/manage > Account > Developer) to update existing projects.", true);
    }
    const project = typeof args.project === "string" ? args.project.trim() : "";
    const content = typeof args.html === "string" ? args.html : "";
    if (!project || !content.trim()) return textResult("project and html are required.", true);
    const filename = typeof args.filename === "string" && args.filename.trim() ? args.filename.trim() : "index.html";
    return callRemoteMcp("/mcp", "update_project", { project, content, filename }, API_KEY);
  }

  if (["check_name", "get_project_files", "get_stats", "publish_form", "get_responses"].includes(name)) {
    if (!API_KEY) {
      return textResult(`Set DROPLY_API_KEY (from droply.so/manage > Account > Developer) to use ${name}.`, true);
    }
    return callRemoteMcp("/mcp", name, args, API_KEY);
  }

  return textResult(`Unknown tool: ${name}`, true);
}

function send(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== "object" || !msg.method) return;
  const hasId = msg.id !== undefined && msg.id !== null;
  if (msg.method === "notifications/initialized" || msg.method.startsWith("notifications/")) return;

  try {
    if (msg.method === "initialize") {
      const asked = String(msg.params?.protocolVersion || "");
      send({
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "droply-mcp", title: "Droply MCP", version: VERSION },
          instructions: "Publish HTML pages and local files to live HTTPS links on droply.page. Works with zero setup (1-hour guest preview + free claim link) or permanently with DROPLY_API_KEY.",
        },
      });
      return;
    }
    if (msg.method === "ping") {
      if (hasId) send({ jsonrpc: "2.0", id: msg.id, result: {} });
      return;
    }
    if (msg.method === "tools/list") {
      send({ jsonrpc: "2.0", id: msg.id, result: { tools: TOOLS } });
      return;
    }
    if (msg.method === "tools/call") {
      const name = String(msg.params?.name || "");
      const args = (msg.params?.arguments && typeof msg.params.arguments === "object") ? msg.params.arguments : {};
      const result = await handleToolCall(name, args);
      send({ jsonrpc: "2.0", id: msg.id, result });
      return;
    }
    if (msg.method === "resources/list") {
      send({ jsonrpc: "2.0", id: msg.id, result: { resources: [] } });
      return;
    }
    if (msg.method === "prompts/list") {
      send({ jsonrpc: "2.0", id: msg.id, result: { prompts: [] } });
      return;
    }
    if (hasId) {
      send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } });
    }
  } catch (err) {
    if (hasId) {
      send({ jsonrpc: "2.0", id: msg.id, error: { code: -32000, message: err?.message || "Internal error" } });
    }
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  void handleMessage(parsed);
});
