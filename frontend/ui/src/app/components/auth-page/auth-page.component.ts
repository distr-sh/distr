import {Component, input} from '@angular/core';
import {PortalLogoComponent} from '../portal-logo/portal-logo.component';

/**
 * The frame of a page shown to signed-out users: the logo above a centered card. The projected content is the body
 * below the heading, and an element with `authPageIcon` goes above the heading.
 */
@Component({
  selector: 'app-auth-page',
  templateUrl: './auth-page.component.html',
  imports: [PortalLogoComponent],
  host: {class: 'block bg-gray-50 dark:bg-gray-900'},
})
export class AuthPageComponent {
  public readonly heading = input<string>();
  public readonly linkToWebsite = input(false);
}
