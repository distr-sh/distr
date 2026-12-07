---
kind: 'step'
number: '05'
label: 'Operate'
keyframes:
  - 'operate-a'
  - 'operate-b'
  - 'operate-c'
title: 'From alert to 1.0.1 without SSH.'
code:
  kind: 'prompt'
  lines:
    - 'The backend at Globex Bank is unhealthy. Find out why.'
beats:
  - 'Alert: backend unhealthy at Globex Bank'
  - 'Agent finds the cause in logs'
  - '1.0.1 rolled out, status healthy'
quote:
  customer: 'trelent'
  text: 'Distr is a super useful tool, especially when we need to deploy into regulated industries where we cannot have direct access to the cluster.'
alt: 'An alert shows the Atlas AI backend at Globex Bank in error. A coding agent reads the backend logs through the Distr API and finds a migration that fails on restart, then Atlas AI 1.0.1 rolls out and the backend turns healthy.'
---

Distr alerts you: the backend at Globex Bank is unhealthy. Your agent reads its logs through the Distr API and finds the cause, a migration that fails when it runs twice. It makes the migration idempotent and tags 1.0.1. The controller rolls it out and the status turns healthy. Nobody logged in to the bank's servers.
