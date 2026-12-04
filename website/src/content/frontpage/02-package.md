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
  customer: 'lerian'
  text: "In the financial sector, infrastructure shouldn't be a barrier to innovation. Our customers need the same speed and agility of cloud-native deployments, but within their own Kubernetes environments."
impact:
  customer: 'lerian'
  figure: 'Every change versioned'
  text: 'Lerian ships Helm charts and OCI images as versioned, fully traceable releases instead of manual scripts.'
alt: 'A coding agent reads the Atlas AI repository and draws its four services (frontend, backend, Postgres and an agent sandbox worker) as an architecture diagram. It packs them into the Distr cube as Atlas AI 1.0.0 with a GitHub Action for future releases.'
---

Ask your agent to bring Atlas AI into Distr. It writes a Docker Compose file and a Helm chart with health checks, plus an env template. It pushes the images to the Distr registry on your domain and creates Atlas AI 1.0.0. A GitHub Action turns every later tag into a new version.
