import type {Anchor} from './types';

export type PassageMotion = 'instant' | 'smooth' | 'smooth-with-highlight';

interface Target {
  page: HTMLElement;
  selector: string;
  anchor: Anchor;
}

// All measurements are CSS pixels relative to the PDF scrollport, at its current zoom.
function destination(container: HTMLElement, {page, selector, anchor}: Target) {
  let rects = Array.from(page.querySelectorAll(selector), mark => mark.getBoundingClientRect());
  if (!rects.length) {
    // A distant PDF.js page can have its canvas and overlay evicted until it enters view.
    const sheet = page.getBoundingClientRect();
    rects = anchor.boxes.map(([l, t, r, b]) => new DOMRect(
      sheet.left + l * sheet.width, sheet.top + t * sheet.height,
      (r - l) * sheet.width, (b - t) * sheet.height));
  }
  const view = container.getBoundingClientRect();
  const x = view.left + container.clientLeft;
  const y = view.top + container.clientTop;
  const left = Math.min(...rects.map(r => r.left));
  const right = Math.max(...rects.map(r => r.right));
  const top = Math.min(...rects.map(r => r.top));
  const bottom = Math.max(...rects.map(r => r.bottom));
  const dx = left < x || right > x + container.clientWidth ? (left + right - container.clientWidth) / 2 - x : 0;
  return {
    left: Math.max(0, Math.min(container.scrollWidth - container.clientWidth, container.scrollLeft + dx)),
    top: Math.max(0, Math.min(container.scrollHeight - container.clientHeight,
      container.scrollTop + (top + bottom - container.clientHeight) / 2 - y)),
  };
}

export class PassageNavigation {
  private frame = 0;
  private arrival?: Target;
  private pulse?: Animation;

  constructor(private container: HTMLElement) {}

  cancel = () => {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.arrival = undefined;
    this.pulse?.cancel();
    this.pulse = undefined;
  };

  get moving() { return Boolean(this.frame || this.arrival); }

  go(page: HTMLElement, id: string, index: number, anchor: Anchor, motion: PassageMotion) {
    this.cancel();
    const target = {page, anchor, selector: `.highlight[data-candidate="${CSS.escape(id)}"][data-anchor="${index}"]`};
    const {left, top} = destination(this.container, target);
    const fromX = this.container.scrollLeft;
    const fromY = this.container.scrollTop;
    const finish = () => {
      this.frame = 0;
      this.container.scrollTo({...destination(this.container, target), behavior: 'instant'});
      if (motion === 'smooth-with-highlight') {
        this.arrival = target;
        this.rendered(page);
      }
    };
    const distance = Math.hypot(left - fromX, top - fromY);
    if (motion === 'instant' || distance < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    const start = performance.now();
    const duration = Math.min(550, 200 + distance * .1);
    const advance = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      if (t === 1) { finish(); return; }
      const eased = t * t * (3 - 2 * t);
      this.container.scrollTo({left: fromX + (left - fromX) * eased, top: fromY + (top - fromY) * eased, behavior: 'instant'});
      this.frame = requestAnimationFrame(advance);
    };
    this.frame = requestAnimationFrame(advance);
  }

  rendered(page: HTMLElement) {
    const target = this.arrival;
    if (target?.page !== page || !page.querySelector('.canvasWrapper canvas[data-rendered-ink="true"]') ||
        !page.querySelector(target.selector)) return;
    this.arrival = undefined;
    this.container.scrollTo({...destination(this.container, target), behavior: 'instant'});
    // Animate the stable page so replacement stroke elements inherit the remaining pulse.
    this.pulse = page.animate([
      {'--passage-pulse': '100%'},
      {'--passage-pulse': '100%', offset: 5 / 7, easing: 'ease-in-out'},
      {'--passage-pulse': '0%'},
    ], {duration: 700});
  }
}
