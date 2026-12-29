# Droply: MCP server, CLI and Claude Code plugin

Put a file or a folder online and get a link like `spring-menu.droply.page`. One command, no config file, no dependencies.

```bash
# Instant 1-hour preview link without an account (max 5 MB)
npx github:fcl11/droply-cli publish ./my-site --guest

# Or sign in and keep it forever
npx github:fcl11/droply-cli publish ./my-site --name my-site
# Published: https://my-site.droply.page
```

[droply.so](https://droply.so) turns HTML files, ZIP websites, PDFs, images, audio, and AI-made pages from ChatGPT, Claude, and Gemini into shareable HTTPS links at `name.droply.page`. This repo holds two ways to use Droply from a terminal:

- a **command-line tool** (`droply`), one file of plain Node
- a **skill for Claude Code**, so you can say "put this online" and get the link back

And Droply's **remote MCP server**, `https://droply.so/mcp`, gives any AI assistant the same tools. A free Droply account is enough for all of them.

## MCP server

Droply is a hosted (remote) MCP server: nothing to install or run. It is listed in the [Official MCP Registry](https://registry.modelcontextprotocol.io/) as `so.droply/droply` and in the [Claude connector directory](https://claude.ai/directory/droply).

- **URL:** `https://droply.so/mcp` (Streamable HTTP)
- **Sign-in:** OAuth 2.1 with your Droply account (dynamic client registration), or an API key sent as `Authorization: Bearer drp_...`

| Client | How to add it |
| --- | --- |
| Claude Code | `claude mcp add --transport http droply https://droply.so/mcp`, or install the plugin below (it adds the server and the skill) |
| Claude.ai and Claude Desktop | Settings → Connectors → find Droply, or add a custom connector with `https://droply.so/mcp` |
| ChatGPT | Install from the ChatGPT Plugin Directory, or add a custom MCP connector with `https://droply.so/mcp` |
| Cursor | `~/.cursor/mcp.json`: `{"mcpServers": {"droply": {"url": "https://droply.so/mcp"}}}` |
| VS Code | `.vscode/mcp.json`: `{"servers": {"droply": {"type": "http", "url": "https://droply.so/mcp"}}}` |

### Tools (v1.1.0, 12 tools + interactive result card)

Supports **MCP Apps** interactive result cards (`text/html;profile=mcp-app`) in Claude and **Apps SDK / Skybridge** cards (`text/html+skybridge`) in ChatGPT, plus automatic pre-launch secret and SEO checks on every publish and update.

| Tool | What it does |
| --- | --- |
| `publish` | Publishes a page, multi-file site, document or files with automatic pre-launch secret check |
| `check_name` | Checks whether a `name.droply.page` link is available and suggests alternatives |
| `get_project_files` | Reads a live project's text source files so assistants can make targeted edits |
| `update_project` | Replaces a project's content on the same link with automatic pre-launch secret check |
| `list_projects` | Lists your live projects |
| `get_project` | One project's link, views, access and files |
| `update_project_settings` | Rename, set or remove a password, hide from search, comments, client review bar, view-only mode |
| `get_stats` | Views, trend vs previous period, visitors, referrers, countries, leads, and mobile share |
| `publish_form` | Builds and publishes an interactive form (classic or guided cards with conditional logic) |
| `update_form` | Edits an existing form on the same link (keeping earlier answers) or closes/reopens it |
| `get_responses` | Reads submitted form responses, optionally since an ISO timestamp |
| `delete_project` | Moves a project to the trash (restorable for 7 days) |

### Example prompts

- "Build a one-page portfolio website for a product designer and publish it as a live link."
- "Create an interactive event RSVP form with dietary options and publish it so guests can reply."
- "Read the files in my spring-menu Droply project, update the prices, and republish on the same link."
- "Show the last 14 days of traffic stats for spring-menu."
- "Check if my-client-preview is available on Droply."

The registry manifest is in [`server.json`](server.json).

### Local stdio MCP server (`droply-mcp`)

For clients that prefer a local stdio MCP command (Claude Desktop, Cursor, Windsurf, Cline), run `bin/droply-mcp.mjs` (`npx -y droply-mcp` once published to npm, or `npx -y github:fcl11/droply-cli#main` via `droply-mcp`):

```json
{
  "mcpServers": {
    "droply": {
      "command": "npx",
      "args": ["-y", "droply-mcp"],
      "env": {
        "DROPLY_API_KEY": "optional_drp_key_for_permanent_projects"
      }
    }
  }
}
```

Leave `DROPLY_API_KEY` blank to publish instant 1-hour preview links with zero setup (returns a free claim link). Add a key from `droply.so/manage` (Account > Developer) for permanent links, `list_projects`, and `update_project`.

## Use it in Claude Code

Install the plugin:

```bash
claude plugin marketplace add fcl11/droply-cli
claude plugin install droply@droply
```

Then ask for what you want:

> Publish the `dist` folder as `spring-menu`.
>
> Update spring-menu with the new prices.
>
> Put a password on it.

Claude runs the tool for you and replies with the link. The first time, your browser opens a Droply page where you sign in and click Allow.

Prefer just the skill? Copy the `skills/droply-publish` folder to `~/.claude/skills/`.

## Use it from the terminal

You need Node 18 or newer.

```bash
# run without installing
npx github:fcl11/droply-cli <command>

# or install the `droply` command
npm install -g github:fcl11/droply-cli
```

```
droply login                         Sign in with your browser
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
```

`<project>` is a name (`spring-menu`), a link or an id. Add `--json` to any command for machine-readable output.

### Publish again, keep the link

Give the project a name. Running the same command later replaces the content, and the link you already shared shows the new version:

```bash
droply publish ./dist --name spring-menu
```

### What gets uploaded

A single file, or everything in the folder except dotfiles (`.git`, `.env`) and `node_modules`. A website needs an `index.html` at the top of the folder. Droply serves files as they are, so run your build first and publish the output folder.

### Signing in

`droply login` opens your browser and saves the sign-in in `~/.config/droply/auth.json`, readable only by you. On a remote machine, open the printed link on your own computer, click Allow, then paste the address the browser ends up on back into the terminal.

For CI and servers, skip the browser and set an API key instead (Droply dashboard, Account, Developer; Plus plan and up):

```bash
DROPLY_API_KEY=drp_... droply publish ./dist --name docs
```

## In GitHub Actions

To publish a folder on every push, use [fcl11/deploy-to-droply](https://github.com/fcl11/deploy-to-droply):

```yaml
- uses: fcl11/deploy-to-droply@v1
  with:
    api-key: ${{ secrets.DROPLY_API_KEY }}
    name: my-docs
    path: ./dist
```

## Limits

- Free accounts have 1 project and 3 MB storage (1 MB for PDFs). Guest `--guest` links stay live for 1 hour (up to 5 MB). [What each plan includes](https://droply.so/help/plans-and-limits).
- One publish carries up to 70 MB. Upload larger projects at [droply.so](https://droply.so).
- Everything you publish is public to anyone with the link, unless you set a password.

## How it works

The tool calls Droply's MCP server at `https://droply.so/mcp`, the same one behind the [Droply connector for Claude](https://claude.ai/directory/droply), with the standard OAuth sign-in. If you'd rather give an assistant the tools directly, add the connector:

```bash
claude mcp add --transport http droply https://droply.so/mcp
```

There is also a REST API: [docs.droply.so](https://docs.droply.so).

## About

Made and maintained by the maker of Droply. Questions and bugs: open an issue here or write to [droply.so/contact](https://droply.so/contact).

MIT licence.

## Droply links and popular use cases

droply.so turns HTML files, ZIP websites, PDFs, images, audio, and AI-made pages from ChatGPT, Claude, and Gemini into shareable HTTPS links at `name.droply.page`. Free plan included (no card needed), with paid plans from $6/month ($5/month billed yearly).

- [HTML to link](https://droply.so/html-to-link): turn any `.html` file or ZIP into a live HTTPS link
- [Host an HTML file free](https://droply.so/host-html-file): zero Git, zero server setup, live `name.droply.page` URL
- [PDF to link](https://droply.so/pdf-to-link): share a PDF as a clean link and swap the file anytime without changing the URL
- [Share Claude Artifacts as a website link](https://droply.so/best-way-to-share-claude-artifacts): publish straight from Claude, ChatGPT, Cursor, or Gemini CLI
- [Tiiny.host alternative](https://droply.so/tiiny-host-alternative): compare features, password protection, analytics, and pricing
- [Pricing](https://droply.so/pricing): Free ($0, no expiry), Starter ($6/mo or $5/mo yearly), Plus ($15/mo or $12/mo yearly)
