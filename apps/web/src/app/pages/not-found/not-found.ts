import { Location } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink, MatButton, MatIcon],
  templateUrl: './not-found.html',
  styleUrl: './not-found.scss',
})
export class NotFound {
  // Requested address: path + query, without the origin.
  protected readonly path = inject(Location).path();
}
