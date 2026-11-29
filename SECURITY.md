# Security policy

Recall stores personal memories, so security reports get priority.

## Reporting a vulnerability

Please don't open a public issue. Report it privately through GitHub: go to the [Security tab](https://github.com/zakiego/recall/security/advisories/new) and choose "Report a vulnerability". Only the maintainer sees the report.

Include what you found, how to reproduce it, and what an attacker could do with it. A proof of concept helps but isn't required.

Please don't test against https://recall.zakiego.com beyond what's needed to show the problem, and never read or change data that isn't yours.

You'll get a reply within 7 days. Once a fix ships, the advisory is published with credit to you, unless you'd rather stay anonymous.

## Supported versions

Only the latest release gets security fixes. Until the first release is tagged, that's the latest commit on `main`.

## Scope

In scope:

- The Go server (`apps/server`)
- The dashboard (`apps/app`)
- The Claude Code hooks (`integrations/claude-code`)
- The edge worker (`apps/edge`)

Out of scope:

- The LLM gateway you point `GATEWAY_URL` at
- Reports that need a compromised server or a malicious admin of the same instance
