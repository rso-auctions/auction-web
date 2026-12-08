import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TENANT } from './tenant';

/** Browser tab title: "<page> – <auction house>", or the house alone. */
@Injectable()
export class TenantTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly tenant = inject(TENANT);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot);
    this.title.setTitle(page ? `${page} – ${this.tenant.name}` : this.tenant.name);
  }
}
