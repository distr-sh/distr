---
kind: 'step'
number: '01'
label: 'Start'
keyframes:
  - 'start'
title: 'Give your coding agent the Distr skill.'
code:
  kind: 'command'
  lines:
    - 'npx skills add https://distr.sh --skill distr --global'
beats:
  - 'Distr skill verified'
  - 'Found Claude Code, Codex, Cursor'
  - 'Distr skill installed in each agent'
quote:
  customer: 'weave'
  text: "Weave has a fully self-hosted offering. It's a huge unlock for us, but we almost didn't build it."
impact:
  customer: 'weave'
  figure: 'Closed Robinhood'
  text: "Weave's self-hosted offering opened the door to Robinhood, a deal it couldn't have closed without Distr."
alt: 'A terminal runs npx skills add https://distr.sh --skill distr --global, verifies the skill and finds three coding agents, then a small Distr cube docks into a Claude Code card as the installed Distr skill.'
---

Run one command. The skills CLI finds the coding agents on your machine (Claude Code, Codex, Cursor) and installs the Distr skill into each. On first use, your agent asks you for a personal access token. Then it can work with Distr for you: create applications, push versions, read deployment logs.
