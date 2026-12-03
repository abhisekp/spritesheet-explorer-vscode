# Spritesheet Explorer for VS Code

Browse and animate texture atlases in a VS Code editor tab. Sprite images and metadata are processed locally.

## Open an atlas

- Right-click an atlas file, sheet image, or atlas folder in Explorer and choose **Open Spritesheet Explorer**.
- Select the metadata and images together for atlases with multiple texture pages or unusual filenames.
- With a tab open, use **Open atlas**, choose a folder, or drop files onto the viewer.

Click a sprite in the atlas or search the sprite tree. Select frames with the checkboxes to preview animation. Use **Slice** for sheet images without metadata. **Export** saves the selected PNG, a ZIP of all sprites and the manifest, or the manifest by itself.

The Explorer context menu supports PNG, WebP, JPEG, GIF, and BMP sheets and XML TextureAtlas, JSON, Atlas, Plist, and YAML metadata. Compatible metadata layouts are inherited from [Spritesheet Explorer](https://github.com/abhisekp/spritesheet-explorer).

## Screenshots

![Sprite tree, selected sprite, and texture atlas in VS Code](vscode-atlas.png)

![Seven-frame animation preview in VS Code](vscode-animation.png)

## Development

Run `npm ci`, `npm test`, and `npm run build`. To debug, launch VS Code with `code --extensionDevelopmentPath=<absolute path to this checkout>`.

Pull requests and branch pushes build and package the extension. Push a tag matching the package version (for example, `v0.1.0`) to publish a release and attach the VSIX. Marketplace publishing uses GitHub Actions Trusted Publishing (OIDC) for the `abhisekp` publisher. The `extension.yml` workflow can also be run manually from `main` to publish its current package version.

