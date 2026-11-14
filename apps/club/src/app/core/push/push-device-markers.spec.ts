import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTO_PROMPT_OFFERED_KEY,
  MANUALLY_DISABLED_KEY,
  isManuallyDisabled,
  markAutoPromptOffered,
  setManuallyDisabled,
  wasAutoPromptOffered,
} from './push-device-markers';

describe('push-device-markers', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('uses the expected storage keys', () => {
    expect(AUTO_PROMPT_OFFERED_KEY).toBe('notifications.proposition-auto');
    expect(MANUALLY_DISABLED_KEY).toBe('notifications.desactive-manuellement');
  });

  it('wasAutoPromptOffered is false by default and true once marked', () => {
    expect(wasAutoPromptOffered()).toBe(false);
    markAutoPromptOffered();
    expect(wasAutoPromptOffered()).toBe(true);
    expect(localStorage.getItem('notifications.proposition-auto')).toBe('1');
  });

  it('setManuallyDisabled(true) sets the marker, false removes it', () => {
    expect(isManuallyDisabled()).toBe(false);
    setManuallyDisabled(true);
    expect(isManuallyDisabled()).toBe(true);
    expect(localStorage.getItem('notifications.desactive-manuellement')).toBe(
      '1',
    );
    setManuallyDisabled(false);
    expect(isManuallyDisabled()).toBe(false);
    expect(
      localStorage.getItem('notifications.desactive-manuellement'),
    ).toBeNull();
  });

  it('reads return false without throwing when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(wasAutoPromptOffered()).toBe(false);
    expect(isManuallyDisabled()).toBe(false);
  });

  it('writes do not throw when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => markAutoPromptOffered()).not.toThrow();
    expect(() => setManuallyDisabled(true)).not.toThrow();
    expect(() => setManuallyDisabled(false)).not.toThrow();
  });
});
