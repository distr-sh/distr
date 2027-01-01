import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {firstValueFrom} from 'rxjs';
import {AuthPageComponent} from '../components/auth-page/auth-page.component';
import {I18nService} from '../i18n/i18n.service';
import {AuthService} from '../services/auth.service';
import {ToastService} from '../services/toast.service';

@Component({
  selector: 'app-verify',
  templateUrl: './verify.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [AuthPageComponent],
})
export class VerifyComponent {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  public requestMailEnabled = true;

  protected readonly labels = this.i18n.labels({
    heading: 'Thanks for signing up!',
    message: "We've sent you an email. Please click the link inside of it to confirm your registration.",
    sendAgain: 'Send again',
    alreadyVerified: 'Already verified?',
    backToLogin: 'Back to Login',
  });

  public async requestMail() {
    this.requestMailEnabled = false;
    try {
      await firstValueFrom(this.auth.requestEmailVerification());
      this.toast.success(this.i18n.translate('Verification email has been sent. Check your inbox.'));
    } catch (e) {
      this.requestMailEnabled = true;
    }
  }

  public async logoutAndRedirectToLogin() {
    await firstValueFrom(this.auth.logout());
    location.assign('/login');
  }
}
