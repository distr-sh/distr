---
kind: 'step'
number: '02'
label: 'Package'
keyframes:
  - 'package'
title: 'One prompt to Atlas AI 1.0.0.'
code:
  kind: 'prompt'
  lines:
    - 'Bring Atlas AI into Distr.'
beats:
  - 'Compose file and Helm chart written'
  - 'Images in your Distr registry'
  - 'Atlas AI 1.0.0 created'
  - 'GitHub Action for future releases'
quote:
  customer: 'snicket-labs'
  text: "Getting a Helm chart onto a customer's cluster was the trickiest part of going self-hosted. Distr filled that gap, and we couldn't be happier."
alt: 'A coding agent reads the Atlas AI repository and draws its four services (frontend, backend, Postgres and an agent sandbox worker) as an architecture diagram. It packs them into the Distr cube as Atlas AI 1.0.0 with a GitHub Action for future releases.'
---

Ask your agent to bring Atlas AI into Distr. It writes a Docker Compose file and a Helm chart with health checks, plus an env template. It pushes the images to the Distr registry on your domain and creates Atlas AI 1.0.0. A GitHub Action turns every later tag into a new version.
