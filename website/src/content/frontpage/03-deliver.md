---
kind: 'step'
number: '03'
label: 'Deliver'
keyframes:
  - 'deliver-a'
  - 'deliver-b'
  - 'deliver-c'
title: 'Your portal. Your domain. One command.'
code:
  kind: 'command'
  lines:
    - 'curl "https://portal.atlas-ai.example/api/v1/connect?targetId=8f3c2a71-…&targetSecret=••••••••" | docker compose -f - up -d'
beats:
  - 'Your portal shows one command'
  - 'Controller connects outbound to your domain'
  - 'Four services healthy, status reported'
quote:
  customer: 'ozgar-ai'
  text: 'We went from hands-on Docker setup calls to an install flow that can be running in minutes.'
impact:
  customer: 'ozgar-ai'
  figure: 'No setup calls'
  text: "Ozgar AI's enterprise customers configure the app in the customer portal and run a single command, so onboarding no longer depends on a call for every deployment."
alt: "The Distr cube turns into Atlas AI's own customer portal at portal.atlas-ai.example, with no Distr logo, showing one connect command. The bank runs it, a controller starts on their server and connects out to that domain, then the four Atlas AI services start and report healthy."
---

Globex Bank logs in to portal.atlas-ai.example. It shows your logo on your domain, with no Distr branding. The bank's admin fills in the env template and copies one command. A controller starts on their VM, connects outbound to your domain and pulls Atlas AI 1.0.0. No setup call. You never need access to that VM.
