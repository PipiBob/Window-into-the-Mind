type Passages = Record<string, string[]>;

const maxTolerance = 8; // CSS pixels in the current viewport.

function distanceTo(rect: DOMRect, x: number, y: number) {
  return Math.hypot(Math.max(rect.left - x, 0, x - rect.right),
    Math.max(rect.top - y, 0, y - rect.bottom));
}

// PDF.js text runs can contain both highlighted and ordinary words. Check words
// in nearby runs so padding cannot claim a closer word from another line or column.
function closerUnrelatedWord(layer: Element, boxes: DOMRect[], x: number, y: number, distance: number) {
  const range = document.createRange();
  for (const span of layer.querySelectorAll('span[role="presentation"]')) {
    if (distanceTo(span.getBoundingClientRect(), x, y) > distance) continue;
    const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      for (const word of (text.textContent ?? '').matchAll(/\S+/g)) {
        range.setStart(text, word.index!);
        range.setEnd(text, word.index! + word[0].length);
        const rect = range.getBoundingClientRect();
        if (distanceTo(rect, x, y) > distance) continue;
        const wordX = Math.max(rect.left, Math.min(x, rect.right));
        const midline = rect.top + rect.height / 2;
        if (!boxes.some(box => wordX >= box.left && wordX <= box.right &&
            midline >= box.top && midline <= box.bottom)) return true;
      }
    }
  }
  return false;
}

function translationTarget(page: Element, x: number, y: number) {
  const nearby = new Map<string, {mark: HTMLElement; distance: number; inReach: boolean; boxes: DOMRect[]}>();
  for (const mark of page.querySelectorAll<HTMLElement>('.highlight[data-candidate][data-anchor]')) {
    const box = mark.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const distance = distanceTo(box, x, y);
    // Include near competitors just outside the hit radius for the ambiguity check.
    if (distance > maxTolerance + 2) continue;
    const inReach = distance <= Math.min(maxTolerance, box.height);
    // All line strokes of one translated excerpt compete as a single target.
    const key = JSON.stringify([mark.dataset.candidate, mark.dataset.anchor]);
    const target = nearby.get(key);
    if (target) {
      target.distance = Math.min(target.distance, distance);
      target.inReach ||= inReach;
      target.boxes.push(box);
    } else nearby.set(key, {mark, distance, inReach, boxes: [box]});
  }
  const [first, second] = [...nearby.values()].sort((a, b) => a.distance - b.distance);
  if (!first?.inReach) return;
  if (first.distance === 0) return second?.distance === 0 ? undefined : first.mark;

  // Shrink the effective reach toward a competing excerpt, leaving a neutral
  // strip around the midpoint. Same-excerpt line gaps need no such strip.
  if (second && second.distance - first.distance <= Math.max(1, second.distance * .2)) return;
  const layer = page.querySelector('.textLayer');
  if (!layer?.childElementCount || closerUnrelatedWord(layer, first.boxes, x, y, first.distance)) return;
  return first.mark;
}

export class TranslationPopup {
  private passages: Passages = {};
  private popup?: HTMLElement;

  setPassages(passages: Passages) {
    this.close();
    this.passages = passages;
  }

  close = () => {
    this.popup?.remove();
    this.popup = undefined;
  };

  listen(container: HTMLElement, signal: AbortSignal) {
    container.addEventListener('contextmenu', this.open, {signal});
    container.addEventListener('scroll', this.close, {signal, passive: true});
    window.addEventListener('resize', this.close, {signal});
    document.addEventListener('pointerdown', event => {
      if (this.popup && !event.composedPath().includes(this.popup)) this.close();
    }, {signal, capture: true});
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.popup) {
        event.preventDefault();
        this.close();
      }
    }, {signal});
  }

  private open = (event: MouseEvent) => {
    const page = event.target instanceof Element && event.target.closest('.page');
    if (!page || !Object.keys(this.passages).length) return;

    // The highlight overlay stays transparent to pointers for normal PDF selection.
    const hit = translationTarget(page, event.clientX, event.clientY);
    const translation = hit && this.passages[hit.dataset.candidate ?? '']?.[Number(hit.dataset.anchor)];
    if (!translation) return;
    event.preventDefault();
    this.close();

    const popup = document.createElement('aside');
    popup.className = 'translation-popup';
    popup.lang = 'zh-CN';
    popup.setAttribute('aria-label', '简体中文译文');
    popup.setAttribute('role', 'status');
    popup.textContent = translation;
    document.body.append(popup);
    this.popup = popup;

    const gap = 10;
    const {width, height} = popup.getBoundingClientRect();
    const below = event.clientY + gap;
    const top = below + height <= document.documentElement.clientHeight - gap
      ? below : event.clientY - height - gap;
    popup.style.left = `${Math.max(gap, Math.min(event.clientX, document.documentElement.clientWidth - width - gap))}px`;
    popup.style.top = `${Math.max(gap, top)}px`;
  };
}
