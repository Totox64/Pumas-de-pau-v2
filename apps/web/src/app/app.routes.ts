import { Route } from '@angular/router';

const home: Route = {
  path: '',
  title: 'Pumas de Pau',
  loadComponent: () => import('./pages/home/home').then((m) => m.Home),
};

// The showcase is a single shell: "" and any other path render the same page
// (no redirect).
export const appRoutes: Route[] = [home, { ...home, path: '**' }];
