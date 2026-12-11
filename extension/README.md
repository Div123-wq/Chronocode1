# ChronoCode VS Code Extension

The extension analyzes the open workspace through the running ChronoCode dashboard server and displays findings inline next to the relevant code.

## Install for regular use

1. From the ChronoCode repository root, install the extension dependencies and package the extension:

```bash
npm run extension:install
npm run extension:package
```

2. In VS Code, open the Extensions view, select the **...** menu, choose **Install from VSIX...**, and select `extension/chronocode-vscode-0.1.1.vsix`.
3. Start the ChronoCode dashboard from the repository root with `npm run dev` and leave it running.
4. Open the developer's Git project folder in VS Code. ChronoCode analyzes it when the workspace opens and refreshes findings while JavaScript or TypeScript files are edited, as well as after files are saved, created, or deleted.

The extension sends the local workspace path to the ChronoCode server at `http://localhost:3000` by default. Unsaved editor contents are included for live analysis only when the configured server is on this computer (`localhost`, `127.0.0.1`, or `::1`); they are never sent to a remote server. Change `chronocode.serverUrl` in VS Code settings if the server uses another URL. With a remote server, automatic analysis refreshes on disk changes instead.

## Run locally during extension development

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

4. Press `F5` in VS Code to open the Extension Development Host, then use **File → Open Folder** in that window to open the Git project you want to analyze.

## Commands

- `ChronoCode: Analyze Workspace`
- `ChronoCode: Open Dashboard`
- `ChronoCode: Clear Inline Findings`

Syntax errors, hotspots, complex functions, and duplicate code appear as inline annotations in the editor; ChronoCode does not add entries to the VS Code Problems panel. Hover over an annotation for details. The status bar shows the latest hotspot/error counts and analysis details. The minimum hotspot level is configurable with `chronocode.minimumLevel`.
