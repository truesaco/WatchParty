# Architectural Decision Records

Sources:
- adr.github.io, "Architectural Decision Records (ADRs)", https://adr.github.io/ (source: https://github.com/adr/adr.github.io)
- MADR template (minimal), https://github.com/adr/madr/blob/develop/template/adr-template-minimal.md
Retrieved: 2026-12-12

## What the sources say
- "An *Architectural Decision Record (ADR)* captures a single AD and its rationale". The collection of ADRs in a project is its *decision log*.
- An AD is "a justified design choice that addresses a functional or non-functional requirement that is architecturally significant".
- Nygard's 2011 blog post "Documenting Architecture Decisions" popularized the concept (linked from adr.github.io).
- The sections of the MADR minimal template:
  - `# {short title, representative of solved problem and found solution}`;
  - `## Context and Problem Statement`;
  - `## Considered Options`;
  - `## Decision Outcome` with `Chosen option: "...", because ...`;
  - an optional `### Consequences` with "Good, because …" and "Bad, because …".

## How WatchParty uses this
- `docs/decisions.md` (D1–D18) is the binding decision log. A new architecturally significant choice gets an ADR in MADR-minimal form, and the project lead approves it before it is added to decisions.md.
- ADRs live in `docs/adr/NNNN-title.md`. The first one is `docs/adr/0001-venues-read-direct-rpc.md` (D15).
- Write one decision per record. Never edit an accepted record. Supersede it with a new one that links back.
