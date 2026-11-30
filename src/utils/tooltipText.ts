/**
 * Leaflet treats a string tooltip as HTML. Addresses and names come from other people (orders, drivers,
 * map data), so they must go in as plain text, never as markup.
 */
export function tooltipText(text: string): HTMLElement {
  const el = document.createElement('span');
  el.textContent = text;
  return el;
}
