/** What was typed into a field of a form, in which line breaks can come as `\r\n`. */
export const textIn = (form: HTMLFormElement, name: string): string =>
  String(new FormData(form).get(name) ?? '')
    .replaceAll('\r\n', '\n')
    .trim();
