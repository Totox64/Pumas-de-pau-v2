import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

/**
 * Minimal image carousel of the feed test page: one image at a time,
 * previous / next buttons and a position counter when there are several.
 */
@Component({
  selector: 'app-feed-carousel',
  imports: [MatIcon, MatIconButton],
  template: `
    <img
      class="carousel__image"
      [src]="images()[index()]"
      alt=""
      loading="lazy"
    />
    @if (images().length > 1) {
      <button
        mat-icon-button
        type="button"
        class="carousel__nav carousel__nav--prev"
        aria-label="Image précédente"
        (click)="move(-1)"
      >
        <mat-icon>chevron_left</mat-icon>
      </button>
      <button
        mat-icon-button
        type="button"
        class="carousel__nav carousel__nav--next"
        aria-label="Image suivante"
        (click)="move(1)"
      >
        <mat-icon>chevron_right</mat-icon>
      </button>
      <span class="carousel__count">{{ position() }}</span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
    }
    .carousel__image {
      display: block;
      width: 100%;
      aspect-ratio: 1;
      object-fit: cover;
    }
    .carousel__nav {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      background: rgb(0 0 0 / 45%);
      color: #fff;
    }
    .carousel__nav--prev {
      left: var(--space-2);
    }
    .carousel__nav--next {
      right: var(--space-2);
    }
    .carousel__count {
      position: absolute;
      right: var(--space-2);
      bottom: var(--space-2);
      padding: 2px var(--space-2);
      border-radius: 999px;
      background: rgb(0 0 0 / 55%);
      color: #fff;
      font: var(--mat-sys-label-small);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeedCarousel {
  readonly images = input.required<readonly string[]>();

  protected readonly index = signal(0);
  protected readonly position = computed(
    () => `${this.index() + 1} / ${this.images().length}`,
  );

  /** Wraps around at both ends. */
  protected move(step: number): void {
    const count = this.images().length;
    this.index.update((current) => (current + step + count) % count);
  }
}
