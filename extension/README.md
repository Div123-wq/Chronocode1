# ChronoCode VS Code Extension

The extension analyzes the open workspace through the running ChronoCode dashboard server and displays hotspot findings in VS Code.

## Run locally

1. Install dependencies:

```bash
npm install
npm run extension:install
```

2. Start ChronoCode:

```bash
npm run dev
```

3. Build the extension:

```bash
npm run extension:compile
```

4. Press `F5` in VS Code and open a Git workspace in the Extension Development Host.

## Commands

- `ChronoCode: Analyze Workspace`
- `ChronoCode: Open Dashboard`
- `ChronoCode: Clear Diagnostics`

Diagnostics appear in the editor and VS Code Problems panel. The minimum level is configurable with `chronocode.minimumLevel`.
