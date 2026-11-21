import { Component } from '@angular/core';
import { Page } from '../../shared/page/page';

/** Attendance rates screen (`/presences`). */
@Component({
  selector: 'app-attendance-rates',
  template: `<app-page heading="Présences" />`,
  imports: [Page],
})
export class AttendanceRates {}
