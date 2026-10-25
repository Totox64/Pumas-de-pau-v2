import { Component } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { clubUrlFor } from '../../club-url';

@Component({
  selector: 'app-home',
  imports: [MatButton],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  readonly clubUrl = clubUrlFor(window.location.hostname);
}
