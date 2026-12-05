---
kind: 'step'
number: '04'
label: 'License'
keyframes:
  - 'license-a'
  - 'license-b'
title: 'Sign the license. Check it offline.'
beats:
  - 'Signed license in your own portal'
  - 'Verified offline, no call home'
quote:
  customer: 'basedash'
  text: 'Having a dedicated space for all our self-hosted customers that can manage authenticated registry access is great.'
impact:
  customer: 'basedash'
  figure: 'No credential spreadsheets'
  text: 'Basedash stopped generating tokens by hand and tracking access in spreadsheets, because each customer target now has its own credentials.'
alt: "In Atlas AI's own portal at portal.atlas-ai.example, a license page for Globex Bank lists Atlas AI 1.x, three images, a validity period and a payload with 20 workers on the enterprise plan, with a signed token. Next to it is Globex Bank's deployment: a controller and four services. The token moves into the deployment, the link to the portal is cut and Atlas AI's backend verifies the license locally with the embedded public key. A green line reads: verified offline, no call home."
---

Decide what Globex Bank gets: Atlas AI 1.x and the three images, until a date you set. Add your own claims, like worker count and plan. Distr signs them into a license key, listed in your own portal. Atlas AI's backend checks it with a public key built into the image. No call home, so it works offline and air-gapped.
