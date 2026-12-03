const vscode = require("vscode");
const { randomBytes } = require("node:crypto");
const { posix } = require("node:path");
const { resolveFiles, imageExtension } = require("./workspace.cjs");

function activate(context) {
  const root = vscode.Uri.joinPath(context.extensionUri, "dist");
  context.subscriptions.push(vscode.commands.registerCommand("spritesheetExplorer.open", async (resource, selection) => {
    try {
      const target = resource ?? vscode.window.activeTextEditor?.document.uri;
      const picked = resource && selection?.length > 1 ? selection : target ? [target] : undefined;
      const files = picked && await resolveFiles(vscode, picked);
      if (files?.length === 0) return;
      const panel = vscode.window.createWebviewPanel("spritesheetExplorer", "Spritesheet Explorer", vscode.ViewColumn.Active, {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [root]
      });
      panel.iconPath = vscode.Uri.joinPath(root, "mark.svg");
      panel.webview.onDidReceiveMessage(async (message) => {
        try {
          if (message?.type === "ready" && files) {
            await sendFiles(panel.webview, files);
          }
          if (message?.type === "open") {
            const chosen = await vscode.window.showOpenDialog({
              canSelectMany: true,
              canSelectFolders: Boolean(message.folder),
              canSelectFiles: !message.folder,
              openLabel: "Open in Spritesheet Explorer",
              filters: { "Sheet and atlas files": ["png", "webp", "jpg", "jpeg", "gif", "bmp", "xml", "json", "atlas", "plist", "yaml", "yml"] }
            });
            if (chosen?.length) {
              const selectedFiles = await resolveFiles(vscode, chosen);
              if (selectedFiles.length) await sendFiles(panel.webview, selectedFiles);
            }
          }
          if (message?.type === "save" && typeof message.name === "string" && typeof message.base64 === "string") {
            const name = posix.basename(message.name.replaceAll("\\", "/")).replace(/[<>:"|?*\x00-\x1f]/g, "_");
            if (!name || name === "." || name === "..") return;
            const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
            const defaultUri = folder ? vscode.Uri.joinPath(folder, name) : vscode.Uri.file(require("node:path").join(require("node:os").homedir(), name));
            const destination = await vscode.window.showSaveDialog({ defaultUri });
            if (destination) await vscode.workspace.fs.writeFile(destination, Buffer.from(message.base64, "base64"));
          }
          if (message?.type === "copy" && typeof message.name === "string") {
            await vscode.env.clipboard.writeText(message.name);
            await panel.webview.postMessage({ type: "copied", name: message.name });
          }
        } catch (error) {
          vscode.window.showErrorMessage("Spritesheet Explorer: " + error.message);
        }
      }, undefined, []);
      panel.webview.html = viewerHtml(panel.webview, root);
    } catch (error) {
      vscode.window.showErrorMessage("Spritesheet Explorer: " + error.message);
    }
  }));
}

async function sendFiles(webview, files) {
  const entries = await Promise.all(files.map(async uri => {
    const name = posix.basename(uri.path);
    const format = name.match(imageExtension)?.[1].toLowerCase();
    return {
      name,
      mime: format ? "image/" + (["jpg", "jpeg"].includes(format) ? "jpeg" : format) : "",
      base64: Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("base64")
    };
  }));
  await webview.postMessage({ type: "files", entries });
}

function viewerHtml(webview, root) {
  const asset = name => webview.asWebviewUri(vscode.Uri.joinPath(root, name));
  const nonce = randomBytes(24).toString("base64");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} blob: data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="explorer-logo" content="${asset("mark.svg")}">
<link rel="stylesheet" href="${asset("viewer.css")}">
<title>Spritesheet Explorer</title>
</head>
<body><div id="root"></div><script nonce="${nonce}" src="${asset("viewer.js")}"></script></body>
</html>`;
}

module.exports = { activate };

