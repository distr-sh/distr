import {Component, input, output} from '@angular/core';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faXmark} from '@fortawesome/free-solid-svg-icons';
import {DialogFocusDirective} from '../../directives/dialog-focus.directive';

let nextHeadingId = 0;

/**
 * The frame of a modal. The projected content is the body, an element with `modalHeading` is appended to the
 * heading and one with `modalFooter` becomes the footer bar.
 */
@Component({
  selector: 'app-modal',
  templateUrl: './modal.component.html',
  imports: [FaIconComponent],
  hostDirectives: [DialogFocusDirective],
  host: {
    class: 'block rounded-lg bg-white shadow-sm dark:border dark:border-gray-700 dark:bg-gray-800',
    '[attr.aria-labelledby]': 'headingId',
  },
})
export class ModalComponent {
  public readonly heading = input<string>();
  public readonly closeDisabled = input(false);
  /** Set to false for a body that runs edge to edge or scrolls on its own, like a table. */
  public readonly padded = input(true);
  public readonly closed = output<void>();

  protected readonly headingId = `modal-heading-${nextHeadingId++}`;
  protected readonly faXmark = faXmark;
}
