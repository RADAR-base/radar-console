import {inject, Injectable} from '@angular/core';
import {ActivatedRouteSnapshot, Resolve, Router,} from '@angular/router';
import {AppClient} from "../models/client";
import {ClientStore} from './client.store';

/** Route data flag: take the client from the list already loaded by a parent route instead of fetching it by id. */
export const CLIENT_FROM_LIST = 'clientFromList';

@Injectable({ providedIn: 'root' })
export class ClientResolver implements Resolve<AppClient | null> {
  private store = inject(ClientStore);
  private router = inject(Router);

  async resolve(route: ActivatedRouteSnapshot): Promise<AppClient | null> {
    const clientId = route.paramMap.get('clientId')!;

    if (route.data[CLIENT_FROM_LIST]) {
      // GET /api/oauth-clients/{id} needs the OAUTHCLIENTS.READ role permission (sys admin only), while the list
      // endpoint only checks the token scope, so project admins can use the list but not fetch a single client.
      const client = this.store.allItems().find(c => c.clientId === clientId) ?? null;
      this.store.selected.set(client);
      if (!client) await this.navigateToParent(route);
      return client;
    }

    await this.store.getByKey(clientId);
    const client = this.store.selected();
    if (!client) await this.router.navigate(['/admin/clients']);
    return client;
  }

  private navigateToParent(route: ActivatedRouteSnapshot): Promise<boolean> {
    const parentSegments = route.pathFromRoot
      .slice(0, -1)
      .flatMap(r => r.url.map(segment => segment.path));
    return this.router.navigate(['/', ...parentSegments]);
  }
}
