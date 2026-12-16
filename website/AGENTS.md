# Agent Instructions

- Import Astro components and TypeScript data via `~/`, not relative paths.
- Never add files to `.prettierignore` or similar as a shortcut.
- Use `pnpm run`, never `npm` or `yarn`.
- `pnpm format` deletes unreferenced images in `src/assets`. Reference an image before adding it; `pnpm images:unused` lists orphans.
- Import the components of a docs page (`Aside`, `Code`, `Steps`, `Tabs`, `TabItem`) from `~/components/docs`. Style a component that Markdown renders in `src/styles/content-components.css`, since Astro does not load the scoped styles of components used inside content collection entries.
- Add a docs page to a topic in `src/docs/topics.ts`, either as a link or through the directory a topic autogenerates, or add it to `pagesWithoutTopic` there. The build fails for a page in neither.
- Keep example files (Compose, `.env`, Helm, Dockerfile, configs) out of fenced code blocks. Save each one under its real name in a folder named after the page, import it with `?raw` and render it with `<Code>`.
- Give blog subheadings a specific topic, e.g. "How Traefik and Docker Swarm routing works" instead of "How It Works".
- Mark every post tagged `Releases` except the latest with `OutdatedReleaseNote` right below its imports, and add it to the previous latest one whenever you publish a release post. Put what the post states that is no longer true, such as a feature it announced as beta, into the note's slot instead of editing the original announcement.
- Never name NGINX or ingress-nginx for Kubernetes routing, since ingress-nginx is retired. Refer to Ingress or the Gateway API in general terms instead of a specific controller.
- Style pages like Distr itself: Flowbite markup with the `primary` and `gray` palettes and the `distr-*` classes in `src/styles/distr.css`. Never add a palette, a gradient band or a hand-written color chain where a `distr-*` class exists, and copy a missing class from `frontend/ui/src/styles/theme.scss` under the same name instead of inventing one.
