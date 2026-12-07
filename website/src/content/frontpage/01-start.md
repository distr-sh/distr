---
kind: 'step'
number: '01'
label: 'Start'
keyframes:
  - 'start'
  - 'start-b'
title: 'Give your coding agent the Distr skill.'
code:
  kind: 'command'
  lines:
    - 'npx skills add https://distr.sh --skill distr --global'
beats:
  - 'Skill verified, agents found, Distr skill installed'
  - 'The example: Atlas AI ships to Globex Bank'
quote:
  customer: 'weave'
  text: "Weave has a fully self-hosted offering. It's a huge unlock for us, but we almost didn't build it."
impact:
  customer: 'weave'
  figure: 'Closed Robinhood'
  text: "Weave's self-hosted offering opened the door to Robinhood, a deal it couldn't have closed without Distr."
alt: 'A terminal runs npx skills add https://distr.sh --skill distr --global, verifies the skill and finds three coding agents, then a small Distr cube docks into a Claude Code card as the installed Distr skill. Then the example begins: Atlas AI, with its four services, delivers through Distr to Globex Bank, which runs it on its own servers, gives Atlas AI no access and reviews every release.'
---

Run one command. The skills CLI finds the coding agents on your machine (Claude Code, Codex, Cursor) and installs the Distr skill into each. On first use, your agent asks you for a personal access token. Then it can work with Distr for you: create applications, push versions, read deployment logs.

The rest of this page follows one example. You are Atlas AI, an agent platform with a frontend, a backend, Postgres and an agent sandbox. Your first enterprise customer, Globex Bank, wants to run it on its own servers.
