import {Component, input, output} from '@angular/core';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faXmark} from '@fortawesome/free-solid-svg-icons';
import {DialogFocusDirective} from '../../directives/dialog-focus.directive';

let nextHeadingId = 0;

/**
 * The frame of a drawer. The projected content is the scrolling body, an element with `drawerDescription` goes
 * below the heading, one with `drawerActions` next to it and one with `drawerFooter` into the bar below the body, which stays visible
 * once the body scrolls.
 */
@Component({
  selector: 'app-drawer',
  templateUrl: './drawer.component.html',
  imports: [FaIconComponent],
  hostDirectives: [DialogFocusDirective],
  host: {
    class: 'flex h-screen flex-col bg-white dark:border-s dark:border-gray-700 dark:bg-gray-800',
    '[attr.aria-labelledby]': 'headingId',
  },
})
export class DrawerComponent {
  public readonly heading = input.required<string>();
  public readonly closed = output<void>();

  protected readonly headingId = `drawer-heading-${nextHeadingId++}`;
  protected readonly faXmark = faXmark;
}
