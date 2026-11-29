# Paseo Tools

A personal Paseo plugin for multi-repository workspaces, chat previews, and sketch attachments. See the [plugin overview](OVERVIEW.md) for features, settings, and runtime requirements.

## Local development

Use Node.js 22.18 or newer to run the TypeScript-backed tests. From the repository root, run the following commands.

```sh
npm ci
npm run build:editor
npm run typecheck
npm test
```

The editor build generates `server/editor-bundle.ts`. Paseo runs the production install and editor build during Git installation.
