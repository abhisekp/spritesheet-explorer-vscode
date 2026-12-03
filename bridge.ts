export const host = acquireVsCodeApi();
declare function acquireVsCodeApi(): { postMessage(data: unknown): void };

export function saveBlob(blob: Blob, name: string) {
  const reader = new FileReader();
  reader.onload = () => host.postMessage({
    type: "save",
    name,
    base64: String(reader.result).split(",", 2)[1],
  });
  reader.readAsDataURL(blob);
}

