import {Component, computed, forwardRef, inject, input, signal} from '@angular/core';
import {ControlValueAccessor, NG_VALUE_ACCESSOR} from '@angular/forms';
import {UserRole} from '@distr-sh/distr-sdk';
import {AuthService} from '../services/auth.service';
import {AccessTokenPermission, AccessTokenResource, AccessTokenScope} from '../types/access-token';
import {accessTokenPermission, accessTokenScopeOptions} from './access-token-scopes';

interface ScopeRow {
  resource: AccessTokenResource;
  writable: boolean;
  permission: AccessTokenPermission | undefined;
}

@Component({
  selector: 'app-access-token-scopes-input',
  templateUrl: './access-token-scopes-input.component.html',
  providers: [
    {provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AccessTokenScopesInputComponent), multi: true},
  ],
})
export class AccessTokenScopesInputComponent implements ControlValueAccessor {
  private readonly organizationKind = inject(AuthService).getOrganizationKind();

  public readonly role = input.required<UserRole | undefined>();

  protected readonly scopes = signal<AccessTokenScope[]>([]);
  protected readonly disabled = signal(false);

  protected readonly rows = computed(() =>
    accessTokenScopeOptions(this.organizationKind, this.role()).map(({resource, writable}): ScopeRow => {
      const permission = accessTokenPermission(this.scopes(), resource);
      // A write scope the role cannot use is shown as the read it amounts to.
      return {resource, writable, permission: permission === 'write' && !writable ? 'read' : permission};
    })
  );
  private readonly writableRows = computed(() => this.rows().filter((row) => row.writable));
  protected readonly hasWritable = computed(() => this.writableRows().length > 0);
  protected readonly allRead = computed(() => this.rows().every((row) => row.permission));
  protected readonly someRead = computed(() => !this.allRead() && this.rows().some((row) => row.permission));
  protected readonly allWrite = computed(
    () => this.hasWritable() && this.writableRows().every((row) => row.permission === 'write')
  );
  protected readonly someWrite = computed(
    () => !this.allWrite() && this.writableRows().some((row) => row.permission === 'write')
  );

  protected toggleRead(row: ScopeRow) {
    this.setPermission([row.resource], row.permission ? undefined : 'read');
  }

  protected toggleWrite(row: ScopeRow) {
    this.setPermission([row.resource], row.permission === 'write' ? 'read' : 'write');
  }

  protected toggleAllRead() {
    const rows = this.allRead() ? this.rows() : this.rows().filter((row) => !row.permission);
    this.setPermission(
      rows.map((row) => row.resource),
      this.allRead() ? undefined : 'read'
    );
  }

  protected toggleAllWrite() {
    this.setPermission(
      this.writableRows().map((row) => row.resource),
      this.allWrite() ? 'read' : 'write'
    );
  }

  private setPermission(resources: AccessTokenResource[], permission: AccessTokenPermission | undefined) {
    const permissions = new Map(this.rows().map((row) => [row.resource, row.permission]));
    resources.forEach((resource) => permissions.set(resource, permission));
    const scopes = [...permissions].flatMap(([resource, resourcePermission]) =>
      resourcePermission ? [`${resource}:${resourcePermission}` as const] : []
    );
    this.scopes.set(scopes);
    this.onTouched();
    this.onChange(scopes);
  }

  writeValue(value: AccessTokenScope[] | null): void {
    this.scopes.set(value ?? []);
  }

  registerOnChange(fn: (v: AccessTokenScope[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  private onChange: (v: AccessTokenScope[]) => void = () => {};
  private onTouched: () => void = () => {};
}
