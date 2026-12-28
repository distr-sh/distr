import {DatePipe} from '@angular/common';
import {Component, computed, inject, input, model, output, signal, TemplateRef} from '@angular/core';
import {FormControl, FormGroup, ReactiveFormsModule} from '@angular/forms';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faCircleExclamation, faPlus, faTrash, faTriangleExclamation} from '@fortawesome/free-solid-svg-icons';
import dayjs from 'dayjs';
import {firstValueFrom} from 'rxjs';
import {RelativeDatePipe} from '../../util/dates';
import {getFormDisplayedError} from '../../util/errors';
import {AlertComponent} from '../components/alert/alert.component';
import {CreatedAccessTokenComponent} from '../components/created-access-token.component';
import {
  EXPIRES_AT_DATE_FORMAT,
  ExpiresAtPickerComponent,
} from '../components/expires-at-picker/expires-at-picker.component';
import {ModalComponent} from '../components/modal/modal.component';
import {AccessTokenManagementService} from '../services/access-tokens.service';
import {DialogRef, OverlayService} from '../services/overlay.service';
import {ToastService} from '../services/toast.service';
import {AccessToken, AccessTokenWithKey} from '../types/access-token';
import {AccessTokenCredential, accessTokenCredentials} from './access-token-credentials';

@Component({
  selector: 'app-access-token-credentials',
  imports: [
    FaIconComponent,
    DatePipe,
    ReactiveFormsModule,
    RelativeDatePipe,
    CreatedAccessTokenComponent,
    ExpiresAtPickerComponent,
    AlertComponent,
    ModalComponent,
  ],
  templateUrl: './access-token-credentials.component.html',
  host: {class: 'block'},
})
export class AccessTokenCredentialsComponent {
  protected readonly faPlus = faPlus;
  protected readonly faTrash = faTrash;
  protected readonly faCircleExclamation = faCircleExclamation;
  protected readonly faTriangleExclamation = faTriangleExclamation;

  private readonly overlay = inject(OverlayService);
  private readonly toast = inject(ToastService);

  public readonly service = input.required<AccessTokenManagementService>();
  /** The id the service knows the token by. */
  public readonly resourceId = input.required<string>();
  public readonly token = input.required<AccessToken>();
  /** What the confirmation before deleting a credential calls the token. */
  public readonly name = input.required<string>();
  public readonly createdTokenLabel = input('Your Personal Access Token');
  /** The token to show with its key, which the server returns only once. */
  public readonly createdToken = model<AccessTokenWithKey | null>(null);
  /** Emits when a credential was added or deleted, so that the token has to be read again. */
  public readonly changed = output<void>();

  protected readonly credentials = computed(() => accessTokenCredentials(this.token()));
  // The key of a token issued before secrets existed keeps authenticating until it is deleted, so
  // adding a secret migrates such a token without cutting off whatever holds the old one.
  protected readonly legacy = computed(() => this.token().legacyKey !== undefined);
  protected readonly canCreateSecret = computed(() => this.credentials().length < 2);
  protected readonly canDeleteCredential = computed(() => this.credentials().length > 1);

  protected readonly secretForm = new FormGroup({expiresAt: new FormControl('', {nonNullable: true})});
  protected readonly secretFormLoading = signal(false);
  private secretModal: DialogRef<void> | null = null;

  protected openSecretModal(template: TemplateRef<unknown>) {
    this.secretForm.reset({expiresAt: dayjs().add(30, 'day').format(EXPIRES_AT_DATE_FORMAT)});
    this.secretModal = this.overlay.showModal(template);
  }

  protected closeSecretModal() {
    this.secretModal?.dismiss();
  }

  protected async createSecret() {
    this.secretFormLoading.set(true);
    const {expiresAt} = this.secretForm.value;
    try {
      const created = await firstValueFrom(
        this.service().createSecret(this.resourceId(), {
          expiresAt: expiresAt ? dayjs(expiresAt).toDate() : undefined,
        })
      );
      this.closeSecretModal();
      this.createdToken.set(created);
      this.toast.success('token added');
      this.changed.emit();
    } catch (e) {
      this.showError(e);
    } finally {
      this.secretFormLoading.set(false);
    }
  }

  protected async deleteCredential(credential: AccessTokenCredential) {
    if (!credential.expired) {
      const confirmation =
        `Really delete ${credential.slot ? `token ${credential.slot}` : 'the legacy token'} of ` +
        `'${this.name()}'? Everything that still authenticates with it stops working.`;
      if (!(await firstValueFrom(this.overlay.confirm(confirmation)))) {
        return;
      }
    }
    try {
      const id = this.resourceId();
      await firstValueFrom(
        credential.slot ? this.service().deleteSecret(id, credential.slot) : this.service().deleteLegacyKey!(id)
      );
      this.toast.success('token deleted');
      // createdToken doesn't say which slot its key is for, but it is always the credential added last.
      // Deleting an older one must not hide the key, since it can't be shown again.
      if (this.credentials().every((it) => it.createdAt <= credential.createdAt)) {
        this.createdToken.set(null);
      }
      this.changed.emit();
    } catch (e) {
      this.showError(e);
    }
  }

  private showError(e: unknown) {
    const message = getFormDisplayedError(e);
    if (message) {
      this.toast.error(message);
    }
  }
}
