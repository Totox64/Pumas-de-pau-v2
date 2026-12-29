import '@angular/compiler';
import '@analogjs/vitest-angular/setup-snapshots';
import { setupTestBed } from '@analogjs/vitest-angular/setup-testbed';

setupTestBed();

// jsdom has no layout: the CDK would treat every element as invisible and warn
// on each `cdkFocusInitial`. A displayed element gets one rectangle.
function isDisplayed(element: Element): boolean {
  if (getComputedStyle(element).display === 'none') return false;
  return !element.parentElement || isDisplayed(element.parentElement);
}

Element.prototype.getClientRects = function (this: Element) {
  const rects =
    this.isConnected && isDisplayed(this) ? [this.getBoundingClientRect()] : [];
  return Object.assign(rects, {
    item: (index: number) => rects[index] ?? null,
  });
};
