/** Saves a file through the browser; the date and the extension are added to the name. */
export function downloadFile(content: Blob, name: string, extension = 'json'): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${new Date().toISOString().slice(0, 10)}.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
