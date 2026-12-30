import {Component, inject, input, signal} from '@angular/core';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faArrowRightLong, faXmark} from '@fortawesome/free-solid-svg-icons';
import {WEBSITE_URL} from '../../../constants';
import {buildConfig} from '../../../data';
import {environment} from '../../../env/env';
import {RequireVendorDirective} from '../../directives/required-role.directive';
import {I18nService} from '../../i18n/i18n.service';
import {NavigationService} from '../../navigation/navigation.service';
import {AuthService} from '../../services/auth.service';
import {SidebarService} from '../../services/sidebar.service';
import {SideBarItemComponent} from './side-bar-item.component';

@Component({
  selector: 'app-side-bar',
  templateUrl: './side-bar.component.html',
  imports: [FaIconComponent, RequireVendorDirective, SideBarItemComponent],
})
export class SideBarComponent {
  protected readonly auth = inject(AuthService);
  protected readonly sidebar = inject(SidebarService);
  protected readonly navigation = inject(NavigationService);
  private readonly i18n = inject(I18nService);

  protected readonly labels = this.i18n.labels({
    sidebar: 'Sidebar',
    new: 'New',
    closeAnnouncement: 'Close announcement',
    announcementTitle: 'Introducing a new Vendor Portal experience',
    announcementText: 'A new home page, a detail page per customer and a home page for your customers.',
    readAnnouncement: 'Read the announcement',
    communityEdition: 'Community Edition',
    thirdPartyLicenses: 'Third-party licenses',
  });

  protected readonly buildConfig = buildConfig;
  protected readonly edition = environment.edition;
  protected readonly websiteUrl = WEBSITE_URL;

  protected readonly faArrowRightLong = faArrowRightLong;
  protected readonly faXmark = faXmark;

  private readonly announcementDismissedKey = 'sidebar.announcementDismissed.new-vendor-portal-experience';
  protected readonly isAnnouncementVisible = signal(localStorage.getItem(this.announcementDismissedKey) !== 'true');

  public readonly isBannerVisible = input<boolean>();
  public readonly isSidebarVisible = input<boolean>();

  protected dismissAnnouncement() {
    localStorage.setItem(this.announcementDismissedKey, 'true');
    this.isAnnouncementVisible.set(false);
  }
}
