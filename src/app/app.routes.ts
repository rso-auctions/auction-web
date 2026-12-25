import { Routes } from '@angular/router';
import { signedInGuard } from './core/auth/signed-in.guard';

export const routes: Routes = [
  {
    path: '',
    title: 'Dražbe',
    loadComponent: () => import('./features/auctions/auctions-page'),
  },
  {
    path: 'drazbe/:id',
    title: 'Dražba',
    loadComponent: () => import('./features/auctions/auction-page'),
  },
  {
    path: 'katalog',
    title: 'Katalog',
    loadComponent: () => import('./features/catalog/catalog-page'),
  },
  {
    path: 'katalog/:id',
    title: 'Predmet',
    loadComponent: () => import('./features/catalog/item-page'),
  },
  {
    path: 'moje-ponudbe',
    title: 'Moje ponudbe',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/auctions/my-bids-page'),
  },
  {
    path: 'racun',
    title: 'Moj račun',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/account/account-page'),
  },
  { path: '**', redirectTo: '' },
];
