import {Injectable} from '@angular/core';

const lastLoginMethodKey = 'LAST_LOGIN_METHOD';
const pendingLoginMethodKey = 'PENDING_LOGIN_METHOD';

@Injectable({
  providedIn: 'root',
})
export class LastLoginMethodService {
  public get(): string | null {
    return localStorage.getItem(lastLoginMethodKey);
  }

  public start(method: string): void {
    sessionStorage.setItem(pendingLoginMethodKey, method);
  }

  public succeed(method = sessionStorage.getItem(pendingLoginMethodKey)): void {
    sessionStorage.removeItem(pendingLoginMethodKey);
    if (method) {
      localStorage.setItem(lastLoginMethodKey, method);
    }
  }

  public fail(): void {
    sessionStorage.removeItem(pendingLoginMethodKey);
  }
}
