import { Component, inject } from '@angular/core';
import { MatAnchor } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { SITE_DATA } from '../../shared/site-data';
import { NewsSection } from './news-section';
import { WeekSection } from './week-section';

@Component({
  selector: 'app-home',
  imports: [MatAnchor, MatIcon, NewsSection, WeekSection],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  protected readonly data = inject(SITE_DATA);
}
