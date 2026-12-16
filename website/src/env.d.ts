/// <reference types="astro/client" />

interface Window {
  // Defined by the inline script of the docs sidebar in src/layouts/DocsLayout.astro
  restoreDocsSidebar(sidebar: HTMLElement): void;
}
