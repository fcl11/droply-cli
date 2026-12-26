---
name: droply-publish
description: Put a web page, site folder, document or file online with Droply and get a shareable link (name.droply.page). Use when the user asks to publish, deploy, host or share something on disk as a link, to update a page that is already on Droply, or to list, rename, password-protect or delete their Droply projects.
---

# Publish to a link with Droply

Droply hosts static files and gives each project a link like `spring-menu.droply.page`. The command-line tool bundled with this skill does it in one command. It needs Node 18 or newer and nothing else.

```bash
node "${CLAUDE_SKILL_DIR}/scripts/droply.mjs" <command>
```

The script sits at `scripts/droply.mjs` next to this file.

## Commands

| Command | What it does |
|---|---|
| `publish <path> [--guest] [--name <name>] [--password <pw>]` | Publishes a file or folder and prints the link. With `--guest`, creates a 1-hour preview link without signing in (up to 5 MB). With `--name`, the link is `<name>.droply.page`; if the user already has a project with that name, it is updated instead |
| `update <project> <path>` | Replaces a project's content. The link stays the same |
| `list` | The user's projects and links |
| `info <project>` | One project: link, access, views |
| `set <project> [--name <new>] [--password <pw>] [--public] [--hide] [--show]` | Rename, set or remove a password, hide from or show in search engines |
| `delete <project>` | Moves a project to the trash (the user can restore it for 7 days) |
| `login` / `logout` | Sign in with the browser / forget the sign-in |

`<project>` is a name, a link or an id. Add `--json` for machine-readable output.

## How to use it well

- **Publish the right folder.** A website needs `index.html` at the top of the folder. Droply serves files as they are: if the project has a build step, run it first and publish the output folder (`dist`, `build`, `out`), not the source.
- **Everything published is public** to anyone with the link, unless it has a password. Publish only what the user asked for. Dotfiles and `node_modules` are skipped; nothing else is, so check the folder for keys, credentials and private data first.
- **Keep the link stable.** When the user changes something that is already online, use `update` (or `publish` with the same `--name`) so the link they shared keeps working. Don't create a second project for a new version.
- **Give the user the link** the command prints, as the last thing in your reply.
- **Ask before breaking a link.** `delete` takes the page offline, and `set --name` makes the old link stop working. Confirm with the user unless they asked for exactly that.

## Signing in

If a command answers `Not signed in`, run `login`. It opens the user's browser on a Droply page where they click Allow, and waits up to 5 minutes; tell the user to look for that tab. A free Droply account is enough.

If no browser can open where you run commands (a remote machine, a container), ask the user to run the login command in their own terminal, where they can see the link it prints. In Claude Code they can type `! node "${CLAUDE_SKILL_DIR}/scripts/droply.mjs" login` in the prompt. For CI or servers, set `DROPLY_API_KEY` to an API key from the Droply dashboard (Account, then Developer; Plus plan and up).

## Limits to know

- A free account has 1 project and 3 MB storage (1 MB for PDFs). Use `--guest` for a zero-signup 1-hour preview up to 5 MB. If publishing fails because of the project limit, offer to update the existing project (`list` shows it) and don't delete anything without asking.
- Passwords need the Plus plan or higher.
- One publish can carry up to 70 MB. Larger projects go through https://droply.so.
- What each plan includes: https://droply.so/help/plans-and-limits
