import {FocusTrapFactory} from '@angular/cdk/a11y';
import {DOCUMENT} from '@angular/common';
import {afterNextRender, DestroyRef, Directive, ElementRef, inject} from '@angular/core';

/**
 * Makes the host a modal dialog for assistive technology and the keyboard: focus moves into it when it opens, stays
 * inside while it is open and returns to where it was on close.
 */
@Directive({
  host: {
    class: 'outline-none',
    role: 'dialog',
    'aria-modal': 'true',
    tabindex: '-1',
  },
})
export class DialogFocusDirective {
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
