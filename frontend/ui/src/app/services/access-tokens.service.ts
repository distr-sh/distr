import {HttpClient} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {Observable} from 'rxjs';
import {
  AccessToken,
  AccessTokenSecretSlot,
  AccessTokenWithKey,
  CreateAccessTokenRequest,
  CreateAccessTokenSecretRequest,
  PatchAccessTokenRequest,
  UpdateAccessTokenScopesRequest,
} from '../types/access-token';

const baseUrl = '/api/v1/settings/tokens';

/** What the components that manage an access token need, whoever owns the token. */
export interface AccessTokenManagementService {
  updateScopes(id: string, request: UpdateAccessTokenScopesRequest): Observable<AccessToken>;
  createSecret(id: string, request: CreateAccessTokenSecretRequest): Observable<AccessTokenWithKey>;
  deleteSecret(id: string, slot: AccessTokenSecretSlot): Observable<void>;
  /** Required only where tokens can still have a legacy key. */
  deleteLegacyKey?(id: string): Observable<void>;
}

@Injectable({providedIn: 'root'})
export class AccessTokensService implements AccessTokenManagementService {
  private readonly httpClient = inject(HttpClient);

  public list(): Observable<AccessToken[]> {
    return this.httpClient.get<AccessToken[]>(baseUrl);
  }

  public create(request: CreateAccessTokenRequest): Observable<AccessTokenWithKey> {
    return this.httpClient.post<AccessTokenWithKey>(baseUrl, request);
  }

  public patch(id: string, request: PatchAccessTokenRequest): Observable<AccessToken> {
    return this.httpClient.patch<AccessToken>(`${baseUrl}/${id}`, request);
  }

  public updateScopes(id: string, request: UpdateAccessTokenScopesRequest): Observable<AccessToken> {
    return this.httpClient.put<AccessToken>(`${baseUrl}/${id}/scopes`, request);
  }

  public delete(id: string): Observable<void> {
    return this.httpClient.delete<void>(`${baseUrl}/${id}`);
  }

  public createSecret(id: string, request: CreateAccessTokenSecretRequest): Observable<AccessTokenWithKey> {
    return this.httpClient.post<AccessTokenWithKey>(`${baseUrl}/${id}/secrets`, request);
  }

  public deleteSecret(id: string, slot: AccessTokenSecretSlot): Observable<void> {
    return this.httpClient.delete<void>(`${baseUrl}/${id}/secrets/${slot}`);
  }

  public deleteLegacyKey(id: string): Observable<void> {
    return this.httpClient.delete<void>(`${baseUrl}/${id}/key`);
  }
}
