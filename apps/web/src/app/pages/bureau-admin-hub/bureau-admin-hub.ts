import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AccountDto } from '@pumas/shared-contracts';
import { ComptesService } from '../../core/comptes/comptes.service';
import { countACompleter } from '../../core/comptes/account-filters';

/** Hub de l'espace bureau (design écran 01) : Référentiel + Comptes. */
@Component({
  selector: 'app-bureau-admin-hub',
  imports: [RouterLink],
  templateUrl: './bureau-admin-hub.html',
  styleUrl: './bureau-admin-hub.scss',
})
export class BureauAdminHub implements OnInit {
  private readonly comptes = inject(ComptesService);
  protected readonly accounts = signal<AccountDto[]>([]);
  protected readonly aCompleter = computed(() => countACompleter(this.accounts()));

  ngOnInit(): void {
    this.comptes.list().subscribe({ next: (a) => this.accounts.set(a), error: () => this.accounts.set([]) });
  }
}
