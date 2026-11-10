import { Component } from '@angular/core';
import { ContentBlocks } from '../../shared/content/content-blocks';
import { REGISTRATION_SECTIONS } from './registration.content';

@Component({
  selector: 'app-registration-page',
  imports: [ContentBlocks],
  templateUrl: './registration-page.html',
  styleUrl: './registration-page.scss',
})
export class RegistrationPage {
  protected readonly sections = REGISTRATION_SECTIONS;
}
