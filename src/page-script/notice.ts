/** One sentence in the corner when something is not saved. A page can neither change nor hide it by accident: it is in a part of the document that its styles and scripts do not reach. */
export function createNotice(): (text: string | null) => void {
  const host = document.createElement('haostudy-notice');
  host.style.cssText =
    'all: initial !important; position: fixed !important; right: 12px !important; bottom: 12px !important; z-index: 2147483647 !important; display: block !important';
  const line = document.createElement('div');
  line.setAttribute('role', 'status');
  line.style.cssText =
    'max-width: 320px; padding: 8px 12px; border-radius: 8px; background: #26272b; color: #f4f4f5; font: 13px/1.4 system-ui, sans-serif; box-shadow: 0 2px 12px rgb(0 0 0 / 0.35)';
  host.attachShadow({ mode: 'closed' }).append(line);
  return (text) => {
    if (text === null) {
      host.remove();
      return;
    }
    line.textContent = text;
    // Also when the page has thrown away everything that was in it.
    if (!host.isConnected) document.documentElement.append(host);
  };
}
