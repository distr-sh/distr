// @ts-check
import {defineEcConfig} from 'astro-expressive-code';

/** @param {{dark: string, light: string}} colors */
const byTheme =
  ({dark, light}) =>
  /** @param {{theme: {type: string}}} context */
  ({theme}) =>
    theme.type === 'dark' ? dark : light;

// Code blocks in the colors of Flowbite's gray panels, switching with <html data-theme>.
export default defineEcConfig({
  themes: ['github-dark-default', 'github-light'],
  themeCssSelector: theme => `[data-theme='${theme.type}']`,
  useDarkModeMediaQuery: false,
  cascadeLayer: 'components',
  plugins: [
    {
      // The typography plugin styles every pre inside .prose, which Expressive Code draws itself
      name: 'not-prose',
      hooks: {
        postprocessRenderedBlockGroup: ({renderData}) => {
          const {properties} = renderData.groupAst;
          properties.className = [
            ...(Array.isArray(properties.className)
              ? properties.className
              : []),
            'not-prose',
          ];
        },
      },
    },
  ],
  styleOverrides: {
    borderRadius: '0.5rem',
    borderWidth: '1px',
    borderColor: byTheme({
      dark: 'var(--color-gray-700)',
      light: 'var(--color-gray-200)',
    }),
    codeBackground: byTheme({
      dark: 'var(--color-gray-800)',
      light: 'var(--color-gray-50)',
    }),
    codeFontFamily: 'var(--font-mono)',
    codeFontSize: '0.875rem',
    codeLineHeight: '1.75',
    codePaddingBlock: '0.75rem',
    codePaddingInline: '1rem',
    uiFontFamily: 'var(--font-sans)',
    uiFontSize: '0.8125rem',
    frames: {
      frameBoxShadowCssValue: 'none',
      editorTabBarBackground: byTheme({
        dark: 'var(--color-gray-900)',
        light: 'var(--color-gray-100)',
      }),
      editorTabBarBorderBottomColor: byTheme({
        dark: 'var(--color-gray-700)',
        light: 'var(--color-gray-200)',
      }),
      editorActiveTabBackground: byTheme({
        dark: 'var(--color-gray-800)',
        light: 'var(--color-gray-50)',
      }),
      editorActiveTabForeground: byTheme({
        dark: 'var(--color-white)',
        light: 'var(--color-gray-900)',
      }),
      editorActiveTabIndicatorTopColor: byTheme({
        dark: 'var(--color-primary-500)',
        light: 'var(--color-primary-600)',
      }),
      editorActiveTabIndicatorBottomColor: 'transparent',
      editorActiveTabBorderColor: 'transparent',
      terminalTitlebarBackground: byTheme({
        dark: 'var(--color-gray-900)',
        light: 'var(--color-gray-100)',
      }),
      terminalTitlebarForeground: byTheme({
        dark: 'var(--color-gray-400)',
        light: 'var(--color-gray-500)',
      }),
      terminalTitlebarBorderBottomColor: byTheme({
        dark: 'var(--color-gray-700)',
        light: 'var(--color-gray-200)',
      }),
      terminalBackground: byTheme({
        dark: 'var(--color-gray-800)',
        light: 'var(--color-gray-50)',
      }),
    },
    textMarkers: {
      lineDiffIndicatorMarginLeft: '0.25rem',
      defaultChroma: '45',
      backgroundOpacity: '60%',
    },
  },
});
