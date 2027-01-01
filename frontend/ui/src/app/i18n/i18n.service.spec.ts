import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {NavigationService} from '../navigation/navigation.service';
import {AuthService} from '../services/auth.service';
import {ContextService} from '../services/context.service';
import {FeatureFlagService} from '../services/feature-flag.service';
import {LicenseKeysService} from '../services/license-keys.service';
import {OrganizationService} from '../services/organization.service';
import {I18nService} from './i18n.service';
import {LanguageSelectorComponent} from './language-selector.component';
import {LANGUAGE_STORAGE_KEY, LanguageService} from './language.service';
import {zhCN} from './zh-CN';

describe('UI language', () => {
  const originalLang = document.documentElement.lang;
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    document.documentElement.lang = originalLang;
  });

  it('uses English for unsupported preferences and updates existing labels in both directions', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'unknown');
    const service = TestBed.inject(LanguageService);
    const i18n = TestBed.inject(I18nService);
    const labels = i18n.labels({login: 'Sign in', missing: 'Missing'});
    expect(labels().login).toBe('Sign in');
    service.setLanguage('zh-CN');
    expect(labels()).toEqual({login: '登录', missing: 'Missing'});
    expect(i18n.translate('constructor')).toBe('constructor');
    expect(i18n.translate('Welcome {name}!', {name: 'Home {name}'})).toBe('欢迎，Home {name}！');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('zh-CN');
    expect(new LanguageService().language()).toBe('zh-CN');
    service.setLanguage('en');
    expect(labels().login).toBe('Sign in');
    expect(document.documentElement.lang).toBe('en');
  });

  it('can still switch if the browser denies access to storage', () => {
    const denied = () => {
      throw new DOMException('Denied', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
    const service = new LanguageService();
    expect(service.language()).toBe('en');
    service.setLanguage('zh-CN');
    expect(service.language()).toBe('zh-CN');
  });

  it('preserves the placeholders in every translation', () => {
    const placeholders = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort();
    for (const [key, translation] of Object.entries(zhCN)) {
      expect(translation.trim()).not.toBe('');
      expect(placeholders(translation), key).toEqual(placeholders(key));
    }
  });

  it('filters options, cancels with Escape and commits with Enter', async () => {
    const fixture = TestBed.createComponent(LanguageSelectorComponent);
    const service = TestBed.inject(LanguageService);
    fixture.detectChanges();
    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    const open = async () => {
      trigger.click();
      fixture.detectChanges();
      await fixture.whenStable();
      return document.querySelector<HTMLInputElement>('[role="combobox"]')!;
    };
    const key = (input: HTMLInputElement, key: string) =>
      input.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
    const input = await open();
    input.value = ' ZH ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(1);
    expect(document.getElementById(input.getAttribute('aria-activedescendant')!)?.textContent).toContain('简体中文');
    key(input, 'Escape');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(service.language()).toBe('en');
    expect(document.activeElement).toBe(trigger);
    const reopened = await open();
    key(reopened, 'ArrowDown');
    key(reopened, 'Enter');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(trigger.textContent).toContain('简体中文');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('translates built-in navigation without rewriting customer links or routes', () => {
    TestBed.configureTestingModule({
      providers: [
        NavigationService,
        {
          provide: AuthService,
          useValue: {
            isVendor: () => false,
            isPartner: () => false,
            isCustomer: () => true,
            hasRole: () => false,
            hasAnyRole: () => false,
            isSuperAdmin: () => false,
          },
        },
        {provide: OrganizationService, useValue: {get: () => of({features: []})}},
        {provide: FeatureFlagService, useValue: {isLicensingEnabled$: of(false)}},
        {provide: LicenseKeysService, useValue: {}},
        {
          provide: ContextService,
          useValue: {
            getCustomerOrganization: () => of(undefined),
            getSidebarLinks: () => of([{id: 'custom', name: 'Home', link: 'https://example.com'}]),
          },
        },
      ],
    });
    const nav = TestBed.inject(NavigationService);
    expect(nav.sections()[0].label).toBe('Software');
    TestBed.inject(LanguageService).setLanguage('zh-CN');
    const entries = nav.sections().flatMap((section) => section.entries);
    expect(nav.sections()[0].label).toBe('软件');
    expect(entries).toContainEqual(expect.objectContaining({label: '首页', route: '/home'}));
    expect(entries).toContainEqual(expect.objectContaining({label: 'Home', href: 'https://example.com'}));
  });
});
