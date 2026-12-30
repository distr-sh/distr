import {HttpClient} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {map, Observable, tap} from 'rxjs';
import {
  AccessToken,
  AccessTokenSecretSlot,
  AccessTokenWithKey,
  CreateAccessTokenSecretRequest,
  UpdateAccessTokenScopesRequest,
} from '../types/access-token';
import {
  CreateServiceAccountRequest,
  PatchServiceAccountRequest,
  ServiceAccount,
  ServiceAccountWithKey,
} from '../types/service-account';
import {AccessTokenManagementService} from './access-tokens.service';
import {DefaultReactiveList} from './cache';
import {customerScopeParams} from './customer-scope';

const baseUrl = '/api/v1/service-accounts';

/** Without a customer organization, the lists are those of the vendor. */
@Injectable({providedIn: 'root'})
export class ServiceAccountsService implements AccessTokenManagementService {
  private readonly httpClient = inject(HttpClient);
  private readonly caches = new Map<string | undefined, DefaultReactiveList<ServiceAccount>>();

  public list(customerOrganizationId?: string): Observable<ServiceAccount[]> {
    return this.cache(customerOrganizationId).get();
  }

  public refresh(customerOrganizationId?: string): Promise<ServiceAccount[]> {
    return this.cache(customerOrganizationId).refresh();
  }

  public create(request: CreateServiceAccountRequest): Observable<ServiceAccountWithKey> {
    return this.httpClient
      .post<ServiceAccountWithKey>(baseUrl, request)
      .pipe(tap(({key: _, ...serviceAccount}) => this.save(serviceAccount)));
  }

  public patch(id: string, request: PatchServiceAccountRequest): Observable<ServiceAccount> {
    return this.httpClient
      .patch<ServiceAccount>(`${baseUrl}/${id}`, request)
      .pipe(tap((serviceAccount) => this.save(serviceAccount)));
  }

  public updateScopes(id: string, request: UpdateAccessTokenScopesRequest): Observable<AccessToken> {
    return this.httpClient.put<ServiceAccount>(`${baseUrl}/${id}/scopes`, request).pipe(
      tap((serviceAccount) => this.save(serviceAccount)),
      map((serviceAccount) => serviceAccount.accessToken)
    );
  }

  public delete(serviceAccount: ServiceAccount): Observable<void> {
    return this.httpClient
      .delete<void>(`${baseUrl}/${serviceAccount.id}`)
      .pipe(tap(() => this.cache(serviceAccount.customerOrganizationId).remove(serviceAccount)));
  }

  /** Leaves the lists as they are, so the caller has to refresh the one the service account is in. */
  public createSecret(id: string, request: CreateAccessTokenSecretRequest): Observable<AccessTokenWithKey> {
    return this.httpClient.post<AccessTokenWithKey>(`${baseUrl}/${id}/secrets`, request);
  }

  /** Leaves the lists as they are, so the caller has to refresh the one the service account is in. */
  public deleteSecret(id: string, slot: AccessTokenSecretSlot): Observable<void> {
    return this.httpClient.delete<void>(`${baseUrl}/${id}/secrets/${slot}`);
  }

  private save(serviceAccount: ServiceAccount) {
    this.cache(serviceAccount.customerOrganizationId).save(serviceAccount);
  }

  private cache(customerOrganizationId: string | undefined): DefaultReactiveList<ServiceAccount> {
    let cache = this.caches.get(customerOrganizationId);
    if (!cache) {
      cache = new DefaultReactiveList(() =>
        this.httpClient.get<ServiceAccount[]>(baseUrl, {params: customerScopeParams(customerOrganizationId)})
      );
      this.caches.set(customerOrganizationId, cache);
    }
    return cache;
  }
}
