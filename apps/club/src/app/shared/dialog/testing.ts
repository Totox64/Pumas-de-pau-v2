import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { of } from 'rxjs';

/** The part of a `MatDialogRef` its opener reads: the dialog closes at once. */
export const dialogRef = (result: unknown) => ({
  afterClosed: () => of(result),
});

/** Signature of `MatDialog.open`, for the mocks whose calls are read back. */
export type OpenDialog<D> = (
  component: unknown,
  config: { data: D },
) => ReturnType<typeof dialogRef>;

/** Opens the "Autres actions" menu of a dialog frame and waits for it. */
export async function openDialogMenu(
  fixture: ComponentFixture<unknown>,
): Promise<void> {
  const trigger = (
    fixture.nativeElement as HTMLElement
  ).querySelector<HTMLButtonElement>('[data-testid=dialog-menu]');
  if (!trigger) throw new Error('No dialog menu trigger');
  trigger.click();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

/** A menu item, looked up in the CDK overlay container. */
export function dialogMenuItem(testId: string): HTMLButtonElement | null {
  return TestBed.inject(OverlayContainer)
    .getContainerElement()
    .querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
}

/** Opens the menu, then clicks the item. */
export async function clickDialogMenuAction(
  fixture: ComponentFixture<unknown>,
  testId: string,
): Promise<void> {
  await openDialogMenu(fixture);
  const item = dialogMenuItem(testId);
  if (!item) throw new Error(`No dialog menu item "${testId}"`);
  item.click();
  fixture.detectChanges();
  await fixture.whenStable();
}
