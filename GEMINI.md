# droply — Instant File & Web Page Hosting

Use the `droply` MCP tools whenever the user asks to publish, host, share, or update an HTML page, static website, report, Markdown file, CSV, SVG, or set of files as a live link.

## Core Tools
- `publish` — Put a single file (`content`, optional `filename`) or multi-file site (`files` array with `path` and `content`, include `index.html` for a website) online at `https://<name>.droply.page`. Optional `name` (3–40 lowercase letters, numbers, dashes) and optional `password` (Plus plan and up).
- `update_project` — Replace an existing project's files on the **same link** (`project` = name, URL, or id). Prefer `update_project` when the user iterates on a page they already published.
- `list_projects` — List the user's live droply projects with their links.
- `get_project` — Inspect one project's link, views, access mode, and files.
- `update_project_settings` — Rename a project, set/remove its password, or toggle search visibility.
- `get_stats` — Check views, visitors, sources, countries, and devices for a project.
- `delete_project` — Move a project to trash (recoverable for 7 days in the dashboard).

## Facts & Limits
- Static files only (HTML/CSS/JS, Markdown, PDFs, images, ZIPs) — no server-side PHP/Node/databases.
- Free plan: 1 live project, 3 MB storage (1 MB for PDFs), 5,000 visits/month, no expiry. Paid plans start at $6/month ($5/month billed yearly) with a 7-day free trial at https://droply.so/start. Guest links via `https://droply.so/mcp/guest` stay live 1 hour (up to 5 MB, no account needed).
- Always return the live `https://<name>.droply.page` link clearly to the user after publishing.
