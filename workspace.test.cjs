const { test } = require("node:test");
const assert = require("node:assert/strict");
const posix = require("node:path").posix;
const { resolveFiles } = require("./workspace.cjs");

class Uri {
  constructor(path) { this.path = path; }
  with(change) { return new Uri(change.path); }
  toString() { return this.path; }
}

const atlas = `<TextureAtlas imagePath="ships.png"><SubTexture name="fighter" x="0" y="0" width="16" height="16"/></TextureAtlas>`;
const entries = new Map([
  ["/assets/space.xml", atlas],
  ["/assets/ships.png", "image"],
  ["/assets/project.json", "{}"],
]);
const vscode = {
  Uri: { joinPath: (uri, name) => new Uri(posix.join(uri.path, name)) },
  FileType: { File: 1, Directory: 2 },
  workspace: { fs: {
    stat: async uri => ({ type: entries.has(uri.path) ? 1 : 2 }),
    readDirectory: async dir => [...entries.keys()].filter(name => posix.dirname(name) === dir.path).map(name => [posix.basename(name), 1]),
    readFile: async uri => Buffer.from(entries.get(uri.path)),
  } },
};

for (const [resource, label] of [["space.xml", "metadata"], ["ships.png", "image"], ["", "folder"]]) {
  test("opens the referenced atlas from its " + label, async () => {
    const selected = [new Uri(posix.join("/assets", resource))];
    const files = await resolveFiles(vscode, selected);
    assert.deepEqual(files.map(file => file.path).sort(), ["/assets/ships.png", "/assets/space.xml"]);
  });
}

test("reports a missing companion for atlas-only selection", async () => {
  const incomplete = { ...vscode, workspace: { fs: {
    ...vscode.workspace.fs,
    readDirectory: async () => [["space.xml", 1]],
  } } };
  await assert.rejects(resolveFiles(incomplete, [new Uri("/assets/space.xml")]), /Could not find the sheet/);
});

