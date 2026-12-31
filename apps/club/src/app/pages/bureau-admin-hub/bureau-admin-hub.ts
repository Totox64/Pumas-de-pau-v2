import { Component } from '@angular/core';
import { NavCard } from '../../shared/nav-card/nav-card';
import { Page } from '../../shared/page/page';

/** Hub of the bureau space (design screen 01): Kanban, Référentiel, Inscription, Partenaires and Notes de frais cards. */
@Component({
  selector: 'app-bureau-admin-hub',
  imports: [NavCard, Page],
  templateUrl: './bureau-admin-hub.html',
  styleUrl: './bureau-admin-hub.scss',
})
export class BureauAdminHub {}
