import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormControl, FormGroup, ReactiveFormsModule, Validators} from '@angular/forms';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {firstValueFrom, take} from 'rxjs';
import {getFormDisplayedError} from '../../util/errors';
import {AuthPageComponent} from '../components/auth-page/auth-page.component';
import {OidcButtonsComponent} from '../components/oidc-buttons.component';
import {TurnstileComponent} from '../components/turnstile.component';
import {AutotrimDirective} from '../directives/autotrim.directive';
import {InnerMarkdownDirective} from '../directives/inner-markdown.directive';
import {PlaceholderDirective} from '../directives/placeholder.directive';
import {I18nService} from '../i18n/i18n.service';
import {AuthService} from '../services/auth.service';
import {PortalService} from '../services/portal.service';
import {ToastService} from '../services/toast.service';

@Component({
  selector: 'app-register',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    AutotrimDirective,
    InnerMarkdownDirective,
    PlaceholderDirective,
    OidcButtonsComponent,
    AuthPageComponent,
    TurnstileComponent,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './register.component.html',
})
export class RegisterComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly portalService = inject(PortalService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  protected readonly labels = this.i18n.labels({
    heading: 'Create an account',
    fullName: 'Full name',
    optional: '(optional)',
    email: 'Your email',
    emailInvalid: 'Email is required and must be a valid email address',
    organizationName: 'Organization name',
    organizationPlaceholder: 'Your Company Name',
    password: 'Password',
    passwordInvalid: 'Password is required and must have at least 8 characters',
    confirmPassword: 'Confirm password',
    passwordMismatch: 'Password mismatch',
    oidc: 'Or sign up with one of these:',
    alreadyHaveAccount: 'Already have an account?',
    loginHere: 'Login here',
  });

  protected readonly loading = signal(false);

  protected readonly turnstileSiteKey = computed(() => this.portalService.loginConfig().turnstileSiteKey);
  protected readonly legalText = computed(() => this.portalService.loginConfig().legalText);
  private readonly turnstile = viewChild(TurnstileComponent);
  private readonly turnstileToken = signal<string | undefined>(undefined);

  public readonly form = new FormGroup(
    {
      email: new FormControl('', [Validators.required, Validators.email]),
      name: new FormControl<string | undefined>(undefined),
      organizationName: new FormControl<string | undefined>(undefined),
      password: new FormControl('', [Validators.required, Validators.minLength(8)]),
      passwordConfirm: new FormControl('', [Validators.required]),
    },
    (control) => (control.value.password === control.value.passwordConfirm ? null : {passwordMismatch: 'error'})
  );

  ngOnInit() {
    const email = this.route.snapshot.queryParamMap.get('email');
    if (email) {
      this.form.patchValue({email});
    }

    this.portalService.portal$.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(({loginConfig}) => {
      if (loginConfig.registration === 'disabled') {
        this.router.navigate(['/login'], {replaceUrl: true});
      }
    });
  }

  protected onTurnstileToken(token: string | undefined): void {
    this.turnstileToken.set(token);
  }

  public async submit(): Promise<void> {
    this.form.markAllAsTouched();
    if (!this.form.valid) {
      return;
    }
    const turnstileToken = this.turnstileToken();
    if (this.turnstileSiteKey() && !turnstileToken) {
      // With an unavailable challenge there is nothing on the page to complete, so say what actually went wrong.
      this.toast.error(
        this.turnstile()?.unavailable()
          ? 'The challenge that proves you are human could not be loaded. Please reload the page and make sure that challenges.cloudflare.com is not blocked.'
          : 'Please complete the challenge that proves you are human, then try again'
      );
      return;
    }

    this.loading.set(true);
    const value = this.form.value;
    try {
      await firstValueFrom(
        this.auth.register(value.email!, value.name, value.organizationName, value.password!, turnstileToken)
      );
      location.assign('/');
    } catch (e) {
      const error = getFormDisplayedError(e);
      if (error) {
        this.toast.error(error);
      }
      this.loading.set(false);
      // A token can only be redeemed once, so a retry needs a new challenge.
      this.turnstile()?.reset();
    }
  }
}
