# `@math3d/cli`

Posts scenes to your math3d account from the command line, for agents and scripts. [ADR-0013](../../docs/adr/0013-oauth-tokens-for-a-cli.md) records how it signs in.

```bash
node packages/cli/src/cli.ts <command>
```

Node runs the TypeScript source directly, from any directory. The rest of this page calls it `math3d`, as its own messages do: `alias math3d='node <repo>/packages/cli/src/cli.ts'`.

| Command                     | What it does                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `auth login`                | Prints a link. Open it in a browser where you are signed in to math3d, and approve the code.                                           |
| `auth logout`               | Revokes this computer's tokens and forgets them.                                                                                       |
| `auth status`               | Asks the server whether this computer is signed in, and names the account. Exit code 1 if not.                                         |
| `scene create <file>`       | Creates a scene in your account from `{ "title"?, "items", "itemOrder" }`.                                                             |
| `scene update <key> <file>` | Changes one of your scenes: any of `{ "title", "items", "itemOrder", "archived" }`.                                                    |
| `scene get <key>`           | Prints a scene, anyone's, as JSON. Needs no sign-in.                                                                                   |
| `scene list`                | Prints your scenes as `{ "items", "count" }`, most recently changed first. `--limit` (20 if omitted) and `--offset` page through them. |

- `<file>` is JSON, or `-` for standard input. The shapes are `SceneCreateSchema` and `ScenePatchSchema` in `webserver/openapi.v1.yaml`.
- `<key>` is the last part of a scene's link.
- `scene create` and `scene update` print `{ "key", "url" }` to standard output, and `scene get` and `scene list` print what they fetched. Their messages go to standard error.
- **Posted math is checked, and not rewritten.** Text outside [the grammar for stored math](../math-grammar/README.md), such as `\sin(x)` for `\sin\left(x\right)`, is refused: the server's answer gives the item's position in `items`, the field, the position in the text and the text around it. `webserver/scenes/seed_scenes/` has example scenes.
- **Posted colors are checked too.** Each `color`'s description in [the API schema](../../webserver/openapi.v1.yaml) says what it may be.

## Signing in

`auth login` uses the OAuth device flow, so it works over SSH: the browser can be on another machine. Only staff accounts can approve a code, for now. Tokens are kept in `~/.config/math3d/credentials.json` (or under `$XDG_CONFIG_HOME`), one sign-in per server; signing in again replaces it. A sign-in lasts while the CLI is used at least every 30 days.

## Another server

Production is the default. Another server must be `https`, unless it is on localhost. For local development:

```bash
MATH3D_API_URL=http://api.math3d.localhost:8000 MATH3D_APP_URL=http://math3d.localhost:3000 node packages/cli/src/cli.ts auth login
```
