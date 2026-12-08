import { Routes } from '@angular/router';
import { signedInGuard } from './core/auth/signed-in.guard';

export const routes: Routes = [
  {
    path: '',
    title: 'Dražbe',
    loadComponent: () => import('./features/auctions/auctions-page'),
  },
  {
    path: 'racun',
    title: 'Moj račun',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/account/account-page'),
  },
  { path: '**', redirectTo: '' },
];
