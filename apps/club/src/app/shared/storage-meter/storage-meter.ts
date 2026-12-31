import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import {
  formatStorage,
  storageLevel,
  type StorageDto,
} from '@pumas/shared-contracts';

/**
 * File storage used out of its limit: one line of text and a thin bar,
 * black normally, in the pending color above the alert ratio and in the loss
 * color once full (the warning icon doubles the color).
 */
@Component({
  selector: 'app-storage-meter',
  imports: [MatIconModule],
  templateUrl: './storage-meter.html',
  styleUrl: './storage-meter.scss',
  host: { '[attr.data-level]': 'level()' },
})
export class StorageMeter {
  readonly storage = input.required<StorageDto>();
  /** Accessible name of the gauge: what the storage holds. */
  readonly label = input.required<string>();

  protected readonly level = computed(() =>
    storageLevel(this.storage().usedBytes, this.storage().limitBytes),
  );
  protected readonly used = computed(() =>
    formatStorage(this.storage().usedBytes),
  );
  protected readonly limit = computed(() =>
    formatStorage(this.storage().limitBytes),
  );
  /** Never beyond the limit: a stored total may exceed it. */
  protected readonly valueNow = computed(() =>
    Math.min(this.storage().usedBytes, this.storage().limitBytes),
  );
  protected readonly percent = computed(() => {
    const { limitBytes } = this.storage();
    return limitBytes > 0 ? (this.valueNow() / limitBytes) * 100 : 100;
  });
  protected readonly valueText = computed(
    () => `${this.used()} utilisés sur ${this.limit()}`,
  );
}
