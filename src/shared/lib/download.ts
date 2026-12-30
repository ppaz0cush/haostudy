/** Saves a file through the browser. */
export function downloadFile(content: Blob, name: string): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The same for an archive. The date is added to its name. */
export const downloadArchive = (content: Blob, name: string): void =>
  downloadFile(content, `${name}-${new Date().toISOString().slice(0, 10)}.zip`);
