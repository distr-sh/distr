# Distr Website

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                    | Action                                           |
| :------------------------- | :----------------------------------------------- |
| `pnpm install`             | Installs dependencies                            |
| `pnpm run dev`             | Starts local dev server at `localhost:4321`      |
| `pnpm run lint`            | Checks the prettier rules                        |
| `pnpm run format`          | Formats the code                                 |
| `pnpm run build`           | Build your production site to `./dist/`          |
| `pnpm run preview`         | Preview your build locally, before deploying     |
| `pnpm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `pnpm run astro -- --help` | Get help using the Astro CLI                     |

## Frontpage animation

The frontpage stage is authored in [website-flow](https://github.com/distr-sh/website-flow): change the keyframes in its `src/engine/storyboard.js`, run `mise run stage-assets` there and copy its `src/engine/` to `src/frontpage-flow/engine/`, its `src/generated/logo.svg` to `src/frontpage-flow/logo.svg` and its `public/stills/` and `public/og.png` (as `public/og-frontpage.png`) over, since the stills, glyphs, cube and OG image are rendered from the engine.

## Docs

The docs pages live in `src/content/docs/` and render through `src/layouts/DocsLayout.astro`. `src/docs/topics.ts` defines the topics of the sidebar and the pages each one lists. The build fails for a page that no topic lists, unless `pagesWithoutTopic` there exempts it. Search runs on [Pagefind](https://pagefind.app), so it only works in a production build (`pnpm run build` and `pnpm run preview`).

## 👀 Want to learn more?

Read [the Astro documentation](https://docs.astro.build).

## Find links without trailing slash

```regexp
\(/([a-z-/]+[a-z-]+)+\)
```
