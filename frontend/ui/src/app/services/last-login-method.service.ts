import {Injectable, signal} from '@angular/core';

const lastLoginMethodKey = 'LAST_LOGIN_METHOD';

@Injectable({
  providedIn: 'root',
})
export class LastLoginMethodService {
  private readonly _method = signal(localStorage.getItem(lastLoginMethodKey));
  public readonly method = this._method.asReadonly();

  public set(method: string): void {
    this._method.set(method);
    localStorage.setItem(lastLoginMethodKey, method);
  }
}
