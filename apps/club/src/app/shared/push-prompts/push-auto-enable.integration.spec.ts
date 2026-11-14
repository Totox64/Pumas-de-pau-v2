import { Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { PushService } from '../../core/push/push.service';
import { SnackService } from '../snack-bar/snack.service';
import { handlePromptAnswer } from './push-auto-enable';

const CONTAINER = 'mat-snack-bar-container';

describe('push-auto-enable avec la vraie snack-bar', () => {
  afterEach(() => TestBed.inject(SnackService).dismiss());

  it('déconnexion puis message affiché aussitôt : ce message reste affiché', async () => {
    const isAuthenticated = signal(true);
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: Router, useValue: { navigateByUrl: vi.fn() } },
        { provide: PushService, useValue: { refreshPermission: vi.fn() } },
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: isAuthenticated.asReadonly(),
            isClosing: () => false,
          },
        },
      ],
    });
    await handlePromptAnswer(
      TestBed.inject(Injector),
      Promise.resolve('default'),
    );
    await vi.waitFor(() =>
      expect(document.querySelector(CONTAINER)?.textContent).toContain(
        'Activer les notifications',
      ),
    );
    TestBed.tick();

    isAuthenticated.set(false);
    TestBed.inject(SnackService).show({
      kind: 'info',
      message: 'Vos rôles ont changé.',
    });
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 300));

    const all = document.querySelectorAll(CONTAINER);
    expect(all).toHaveLength(1);
    expect(all[0].textContent).toContain('Vos rôles ont changé.');
  });
});
