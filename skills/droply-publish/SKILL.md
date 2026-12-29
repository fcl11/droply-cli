---
name: droply-publish
description: Publish HTML pages, multi-file websites, interactive forms, PDFs, documents, and folders to live droply.page links via Droply MCP or CLI. Use when asked to publish, deploy, host or share pages or forms, check link availability, read and update existing Droply projects on the same link, inspect traffic analytics or form responses, or manage project settings.
---

# Publish to a link with Droply

Droply hosts static files and interactive forms at links like `spring-menu.droply.page`. You can use either the **remote Droply MCP server** (`https://droply.so/mcp`) or the **bundled local CLI** (`scripts/droply.mjs`, best for uploading local folders on disk such as `dist/` or `build/`).

## 1. Remote MCP server (`https://droply.so/mcp`, 12 tools)

When the Droply MCP connector is connected, prefer these tools:

| Tool | What it does |
| --- | --- |
| `check_name` | Check if `name.droply.page` is available and get a free suggestion if taken |
| `publish` | Publish HTML, Markdown, CSV, SVG, or multi-file sites with automatic pre-launch secret scanning |
| `get_project_files` | Read the text source files of an existing live project before making targeted edits |
| `update_project` | Replace a project's content on the same URL with automatic pre-launch secret scanning |
| `list_projects` | List live projects with links, access mode, and views |
| `get_project` | Inspect one project's link, views, access setting, and files |
| `update_project_settings` | Rename, set/remove password, `hide_from_search`, `comments_enabled`, `review_bar_enabled`, or `view_only` |
| `get_stats` | Views, period-over-period trend, visitors, referrers, countries, leads, and mobile share |
| `publish_form` | Build and publish an interactive form (`classic` or guided `cards`, optional `showIf` logic) |
| `update_form` | Edit an existing form on the same link (keeps prior answers) or close/reopen it |
| `get_responses` | Read submitted form responses (optionally only after an ISO `since` timestamp) |
| `delete_project` | Move a project to the trash (restorable for 7 days) |

- **Read before editing:** call `get_project_files` before calling `update_project` on a project you did not just write.
- **Address secret warnings immediately:** if `publish` or `update_project` flags a leaked API key or private key, warn the user, remove it from client-side files, and re-update.
- **Safe forms:** never collect passwords, payment card details, CVV/CVC, bank info, or SSNs.

## 2. Local CLI (uploading files or folders from disk)

The command-line tool bundled with this skill needs Node 18 or newer and zero dependencies:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/droply.mjs" <command>
```

| Command | What it does |
| --- | --- |
| `publish <path> [--guest] [--name <name>] [--password <pw>]` | Publishes a file or folder and prints the link. With `--guest`, creates a 1-hour preview link without signing in (up to 5 MB). With `--name`, updates the existing project if you already own that name |
| `update <project> <path>` | Replaces a project's content. The link stays the same |
| `list` | Lists your projects and links |
| `info <project>` | One project: link, access, views |
| `set <project> [--name <new>] [--password <pw>] [--public] [--hide] [--show]` | Rename, set/remove password, hide from or show in search engines |
| `delete <project>` | Moves a project to the trash (restorable for 7 days) |
| `login` / `logout` | Sign in with the browser / forget the sign-in |

`<project>` is a name, a link or an id. Add `--json` for machine-readable output.

## How to use it well

- **Publish the right folder.** A website needs `index.html` at the top of the folder. Droply serves files as they are: if the project has a build step, run it first and publish the output folder (`dist`, `build`, `out`), not the source.
- **Everything published is public** to anyone with the link, unless it has a password. Dotfiles and `node_modules` are skipped by the CLI; check folders for keys, credentials, and private data first.
- **Keep the link stable.** When updating something already online, use `update_project` / `update` (or `publish --name`) so the shared URL keeps working.
- **Give the user the link** as the last thing in your reply.
- **Ask before breaking a link.** `delete` / `delete_project` takes the page offline, and renaming breaks the old link. Confirm unless the user asked for exactly that.

## Signing in (CLI)

If a CLI command answers `Not signed in`, run `login`. It opens the browser on a Droply page where the user clicks Allow, and waits up to 5 minutes. On a remote machine without a browser, ask the user to run `! node "${CLAUDE_SKILL_DIR}/scripts/droply.mjs" login` in Claude Code or set `DROPLY_API_KEY` (Dashboard > Account > Developer; Plus and up).

## Limits to know

- Free accounts have 1 project and 3 MB storage (1 MB for PDFs). Guest `--guest` links stay online for 1 hour (up to 5 MB).
- One CLI publish carries up to 70 MB. Larger projects go through https://droply.so.
- What each plan includes: https://droply.so/help/plans-and-limits
