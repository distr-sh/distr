import {Component, inject, input} from '@angular/core';
import {FormControl, ReactiveFormsModule, Validators} from '@angular/forms';
import {AutotrimDirective} from '../directives/autotrim.directive';
import {I18nService} from '../i18n/i18n.service';
import {PortalService} from '../services/portal.service';

export const mfaCodeValidators = [
  Validators.required,
  Validators.pattern(/^(\d{6}|\w{5}-\w{5})$/),
  Validators.minLength(6),
  Validators.maxLength(11),
];

export function newMfaCodeControl(): FormControl<string> {
  return new FormControl('', {nonNullable: true, validators: mfaCodeValidators});
}

@Component({
  selector: 'app-mfa-code-input',
  imports: [ReactiveFormsModule, AutotrimDirective],
  templateUrl: './mfa-code-input.component.html',
})
export class MfaCodeInputComponent {
  public readonly control = input.required<FormControl<string>>();
  protected readonly supportEmail = inject(PortalService).supportEmail;
  private readonly i18n = inject(I18nService);

  protected readonly labels = this.i18n.labels({
    label: 'MFA Code',
    placeholder: 'Enter code',
    hint: 'You can use a code from your authenticator app or a one-time recovery code.',
    lostAccess: 'If you lost access to your authenticator app and recovery codes, please contact our',
    support: 'support',
    lostAccessSuffix: 'to regain access to your account.',
    required: 'Please enter your MFA code',
  });
}
