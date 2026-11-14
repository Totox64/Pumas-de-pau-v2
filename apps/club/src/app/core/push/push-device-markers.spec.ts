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

  it('clés de stockage attendues', () => {
    expect(AUTO_PROMPT_OFFERED_KEY).toBe('notifications.proposition-auto');
    expect(MANUALLY_DISABLED_KEY).toBe('notifications.desactive-manuellement');
  });

  it('wasAutoPromptOffered : false par défaut, true une fois le marqueur posé', () => {
    expect(wasAutoPromptOffered()).toBe(false);
    markAutoPromptOffered();
    expect(wasAutoPromptOffered()).toBe(true);
    expect(localStorage.getItem('notifications.proposition-auto')).toBe('1');
  });

  it('setManuallyDisabled(true) pose le marqueur, false le retire', () => {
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

  it('stockage indisponible : les lectures renvoient false sans lever', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(wasAutoPromptOffered()).toBe(false);
    expect(isManuallyDisabled()).toBe(false);
  });

  it('stockage indisponible : les écritures ne lèvent pas', () => {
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
