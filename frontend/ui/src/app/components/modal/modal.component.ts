import {FocusTrapFactory} from '@angular/cdk/a11y';
import {DOCUMENT} from '@angular/common';
import {afterNextRender, Component, DestroyRef, ElementRef, inject, input, output} from '@angular/core';
import {FaIconComponent} from '@fortawesome/angular-fontawesome';
import {faXmark} from '@fortawesome/free-solid-svg-icons';

let nextHeadingId = 0;

/**
 * The frame of a modal. The projected content is the body, an element with `modalHeading` is appended to the
 * heading and one with `modalFooter` becomes the footer bar.
 *
 * Focus moves into the modal when it opens, stays inside while it is open and returns to where it was on close.
 */
@Component({
  selector: 'app-modal',
  templateUrl: './modal.component.html',
  imports: [FaIconComponent],
  host: {
    class: 'block rounded-lg bg-white shadow-sm outline-none dark:border dark:border-gray-700 dark:bg-gray-800',
    role: 'dialog',
    'aria-modal': 'true',
    '[attr.aria-labelledby]': 'headingId',
    tabindex: '-1',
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

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const document = inject(DOCUMENT);
    const previouslyFocused = document.activeElement;
    // The anchors go next to the host, which is not in the DOM until the first render.
    const focusTrap = inject(FocusTrapFactory).create(element, true);

    afterNextRender(() => {
      focusTrap.attachAnchors();
      // A field with `autofocus` may already have taken the focus.
      if (!element.contains(document.activeElement)) {
        element.focus();
      }
    });

    inject(DestroyRef).onDestroy(() => {
      focusTrap.destroy();
      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    });
  }
}
