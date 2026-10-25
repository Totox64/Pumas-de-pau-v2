import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { clubUrlFor, HOSTNAME } from '../../club-url';

@Component({
  selector: 'app-home',
  imports: [MatButton],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly clubUrl = clubUrlFor(inject(HOSTNAME));
}
