/**
 * Reads a Blob/File as UTF-8 text. jsdom's Blob does not implement .text(), so
 * tests use FileReader instead of the browser-only helper.
 */
export function readBlobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read blob.'));
    reader.readAsText(blob);
  });
}
