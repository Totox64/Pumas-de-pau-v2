import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Hub of the bureau space (design screen 01): Référentiel + Comptes. */
@Component({
  selector: 'app-bureau-admin-hub',
  imports: [RouterLink],
  templateUrl: './bureau-admin-hub.html',
  styleUrl: './bureau-admin-hub.scss',
})
export class BureauAdminHub {}
