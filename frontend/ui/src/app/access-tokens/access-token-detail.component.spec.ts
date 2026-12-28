import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {provideRouter, Router} from '@angular/router';
import {RouterTestingHarness} from '@angular/router/testing';
import {of} from 'rxjs';
import {AuthService} from '../services/auth.service';
import {CreatedAccessTokenStore} from '../services/created-access-token.service';
import {OverlayService} from '../services/overlay.service';
import {AccessToken, AccessTokenWithKey} from '../types/access-token';
import {AccessTokenDetailComponent} from './access-token-detail.component';

const legacyToken: AccessToken = {
  id: '11111111-1111-1111-1111-111111111111',
  keyId: 'distr-2LTMfjV5xU8',
  createdAt: '2026-01-01T00:00:00Z',
  label: 'legacy',
  scopes: ['registry:read'],
  legacyKey: {keyId: 'distr-4f3ab1c2d3e4f506', createdAt: '2026-01-01T00:00:00Z'},
  secrets: [],
};

const sibling: AccessToken = {
  ...legacyToken,
  id: '22222222-2222-2222-2222-222222222222',
  label: 'sibling',
};

const rotatingToken: AccessToken = {
  id: '33333333-3333-3333-3333-333333333333',
  keyId: 'distr-2LTMfjV5xU8',
  createdAt: '2026-01-01T00:00:00Z',
  label: 'rotating',
  scopes: ['registry:read'],
  secrets: [
    {slot: 1, createdAt: '2026-01-01T00:00:00Z', expiresAt: '2026-02-01T00:00:00Z'},
    {slot: 2, createdAt: '2026-01-01T00:00:00Z'},
  ],
};

const created: AccessTokenWithKey = {...legacyToken, key: 'distr-2LTMfjV5xU8sJfF1M0hIm8_secret'};

describe('AccessTokenDetailComponent', () => {
  let httpTesting: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{path: 'settings/access-tokens/:accessTokenId', component: AccessTokenDetailComponent}]),
        {
          provide: AuthService,
          useValue: {getClaims: () => ({role: 'admin'}), getOrganizationKind: () => 'vendor'},
        },
        {provide: OverlayService, useValue: {confirm: () => of(false)}},
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => httpTesting.verify());

  function rendered() {
    harness.detectChanges();
    return harness.routeNativeElement?.textContent ?? '';
  }

  async function open(token: AccessToken, tokens: AccessToken[] = [legacyToken, sibling]) {
    await TestBed.inject(Router).navigateByUrl(`/settings/access-tokens/${token.id}`);
    harness.detectChanges();
    httpTesting.expectOne('/api/v1/settings/tokens').flush(tokens);
    await harness.fixture.whenStable();
    return rendered();
  }

  async function clickDeleteCredential(index: number) {
    const buttons = harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>(
      'button[aria-label="Delete token"]'
    );
    buttons[index].click();
    await harness.fixture.whenStable();
  }

  it('opens a token that has neither secrets nor an explicit role', async () => {
    expect(await open(legacyToken)).toContain('Add token');
  });

  it('shows the token a create handed over', async () => {
    TestBed.inject(CreatedAccessTokenStore).put(created);
    expect(await open(legacyToken)).toContain(created.key);
  });

  it('does not carry the token over to a sibling', async () => {
    TestBed.inject(CreatedAccessTokenStore).put(created);
    await open(legacyToken);

    await TestBed.inject(Router).navigateByUrl(`/settings/access-tokens/${sibling.id}`);
    await harness.fixture.whenStable();

    expect(rendered()).not.toContain(created.key);
  });

  it('saves only what a token could do under the role it was created with', async () => {
    const viewerToken: AccessToken = {
      ...rotatingToken,
      userRole: 'read_only',
      scopes: ['applications:write', 'registry:write'],
    };
    await open(viewerToken, [viewerToken]);
    const checkbox = (label: string) =>
      harness.routeNativeElement!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    expect(checkbox('Read applications').checked).toBe(true);
    expect(checkbox('Write applications').checked).toBe(false);

    checkbox('Read registry').click();
    harness.detectChanges();
    [...harness.routeNativeElement!.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Save scopes')!
      .click();

    const request = httpTesting.expectOne({
      method: 'PUT',
      url: `/api/v1/settings/tokens/${viewerToken.id}/scopes`,
    });
    expect(request.request.body).toEqual({scopes: ['applications:read']});
    harness.detectChanges();
    expect(checkbox('Read registry').disabled).toBe(true);

    request.flush({...viewerToken, userRole: undefined, scopes: ['applications:read']});
    await harness.fixture.whenStable();
    expect(rendered()).not.toContain('This token was created with the role');
    expect(checkbox('Read registry').disabled).toBe(false);
    expect(checkbox('Read registry').checked).toBe(false);
  });

  it('deletes an expired token without confirmation', async () => {
    await open(rotatingToken, [rotatingToken]);

    await clickDeleteCredential(0);

    httpTesting.expectOne({method: 'DELETE', url: `/api/v1/settings/tokens/${rotatingToken.id}/secrets/1`}).flush(null);
  });

  it.each([
    {deleted: 'old', slot: 1, isKeyShown: true},
    {deleted: 'new', slot: 2, isKeyShown: false},
  ])('shows a new key only while its token exists when the $deleted token is deleted', async ({slot, isKeyShown}) => {
    const token: AccessToken = {
      ...rotatingToken,
      secrets: [
        {slot: 1, createdAt: '2026-01-01T00:00:00Z'},
        {slot: 2, createdAt: '2026-06-01T00:00:00Z'},
      ],
    };
    vi.spyOn(TestBed.inject(OverlayService), 'confirm').mockReturnValue(of(true));
    TestBed.inject(CreatedAccessTokenStore).put({...token, key: created.key});
    expect(await open(token, [token])).toContain(created.key);

    await clickDeleteCredential(slot - 1);
    httpTesting.expectOne({method: 'DELETE', url: `/api/v1/settings/tokens/${token.id}/secrets/${slot}`}).flush(null);
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
    httpTesting
      .expectOne('/api/v1/settings/tokens')
      .flush([{...token, secrets: token.secrets.filter((secret) => secret.slot !== slot)}]);
    await harness.fixture.whenStable();

    expect(rendered().includes(created.key)).toBe(isKeyShown);
  });

  it('does not delete a token that still works when the confirmation is declined', async () => {
    await open(rotatingToken, [rotatingToken]);

    await clickDeleteCredential(1);

    httpTesting.expectNone({method: 'DELETE', url: `/api/v1/settings/tokens/${rotatingToken.id}/secrets/2`});
  });
});
