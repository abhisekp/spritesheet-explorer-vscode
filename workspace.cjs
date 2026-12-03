const path = require("node:path").posix;
const { parseAtlas } = require("./atlas.mjs");

const imageExtension = /\.(png|webp|jpe?g|gif|bmp)$/i;
const atlasExtension = /\.(xml|json|atlas|plist|ya?ml)$/i;
const stem = name => name.replace(/\.[^.]+$/, "").toLowerCase();

async function resolveFiles(vscode, selected) {
  const fs = vscode.workspace.fs;
  const entries = async folder => (await fs.readDirectory(folder))
    .filter(([name, type]) => (type & vscode.FileType.File) && (imageExtension.test(name) || atlasExtension.test(name)))
    .map(([name]) => vscode.Uri.joinPath(folder, name));
  const files = [];
  const directories = [];
  for (const uri of selected) {
    const type = (await fs.stat(uri)).type;
    if (type & vscode.FileType.Directory) directories.push(uri);
    else if (imageExtension.test(uri.path) || atlasExtension.test(uri.path)) files.push(uri);
  }
  if (!files.length && !directories.length) throw Error("Select a sheet image, atlas file, or atlas folder.");

  const named = uri => path.basename(uri.path);
  const siblingFolder = uri => uri.with({ path: path.dirname(uri.path) });
  const refs = async atlas => {
    const text = new TextDecoder().decode(await fs.readFile(atlas));
    return [...new Set(parseAtlas(text, named(atlas)).map(frame => frame.page).filter(Boolean))];
  };
  const matchingImages = async (atlas, siblings) => {
    const images = siblings.filter(uri => imageExtension.test(uri.path));
    const declared = await refs(atlas);
    const matching = declared.length
      ? declared.map(name => images.find(uri => named(uri).toLowerCase() === path.basename(name.replaceAll("\\", "/")).toLowerCase()))
      : images.filter(uri => stem(named(uri)) === stem(named(atlas)));
    if (!matching.length || matching.some(uri => !uri)) throw Error("Could not find the sheet for " + named(atlas) + ". Select the atlas and image together.");
    return matching;
  };

  for (const folder of directories) {
    const siblings = await entries(folder);
    const candidates = [];
    for (const atlas of siblings.filter(uri => atlasExtension.test(uri.path))) {
      try {
        candidates.push({ atlas, images: await matchingImages(atlas, siblings) });
      } catch {
        // Folders can also contain unrelated XML and JSON files.
      }
    }
    if (candidates.length === 1) files.push(candidates[0].atlas, ...candidates[0].images);
    else if (candidates.length > 1) {
      const choice = await vscode.window.showQuickPick(candidates.map(candidate => ({ label: named(candidate.atlas), candidate })), { placeHolder: "Choose a texture atlas" });
      if (!choice) return [];
      files.push(choice.candidate.atlas, ...choice.candidate.images);
    } else {
      const images = siblings.filter(uri => imageExtension.test(uri.path));
      if (images.length === 1) files.push(images[0]);
      else throw Error("Select an atlas file or image in this folder.");
    }
  }

  const atlases = files.filter(uri => atlasExtension.test(uri.path));
  const images = files.filter(uri => imageExtension.test(uri.path));
  if (atlases.length && !images.length) {
    for (const atlas of atlases) files.push(...await matchingImages(atlas, await entries(siblingFolder(atlas))));
  } else if (!atlases.length && images.length === 1) {
    const image = images[0];
    const siblings = await entries(siblingFolder(image));
    for (const atlas of siblings.filter(uri => atlasExtension.test(uri.path))) {
      let matching;
      try { matching = await matchingImages(atlas, siblings); } catch { continue; }
      if (matching.some(uri => uri.toString() === image.toString())) {
        files.push(atlas, ...matching);
        break;
      }
    }
  }
  return [...new Map(files.map(uri => [uri.toString(), uri])).values()];
}

module.exports = { resolveFiles, imageExtension };

