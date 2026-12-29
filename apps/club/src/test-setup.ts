import '@angular/compiler';
import '@analogjs/vitest-angular/setup-snapshots';
import { setupTestBed } from '@analogjs/vitest-angular/setup-testbed';

setupTestBed();

// jsdom has no layout: the CDK would treat every element as invisible and warn
// on each `cdkFocusInitial`. A displayed element gets one rectangle.
Element.prototype.getClientRects = function (this: Element) {
  let displayed = this.isConnected;
  for (let el: Element | null = this; displayed && el; el = el.parentElement) {
    displayed = getComputedStyle(el).display !== 'none';
  }
  const rects = displayed ? [this.getBoundingClientRect()] : [];
  return Object.assign(rects, {
    item: (index: number) => rects[index] ?? null,
  });
};
