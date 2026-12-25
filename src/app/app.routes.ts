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
    path: 'moji-predmeti',
    title: 'Moji predmeti',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/items/my-items-page'),
  },
  {
    path: 'moji-predmeti/nov',
    title: 'Nov predmet',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/items/item-form-page'),
  },
  {
    path: 'moji-predmeti/:id',
    title: 'Uredi predmet',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/items/item-form-page'),
  },
  {
    path: 'moji-predmeti/:id/drazba',
    title: 'Nova dražba',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/items/schedule-page'),
  },
  {
    path: 'pregled',
    title: 'Pregled predmetov',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/moderation/moderation-page'),
  },
  {
    path: 'racun',
    title: 'Moj račun',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/account/account-page'),
  },
  { path: '**', redirectTo: '' },
];
