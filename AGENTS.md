# Agent Engineering Guidelines (Billing Service)

## 1. Tooling & Token Efficiency
- **MCP First:** Prefer available MCP tools/servers before falling back to manual shell scripts or workarounds.
- **Optimize Token Usage:** Search/locate with targeted `grep`/`rg` before reading files; read only relevant line ranges.
- **Minimal Comments:** Do not add unnecessary or obvious comments; only document non-obvious *why* decisions or public SDK contracts.

## 2. Code Quality, Modularity & Strict TypeScript
- **Modular Architecture:** Keep routes, D1 helpers, webhook dispatchers, Preact UI views/components, and SDK modules small and single-purpose.
- **Strict TypeScript (Zero `any`):** `strict: true` everywhere. Never use `any`; use explicit types, generics, or `unknown` with narrowing.
- **Latest Docs & Best Practices:** Follow current Preact, Vite, Hono, Cloudflare Workers/D1/Secrets Store, and npm packaging best practices. Avoid deprecated APIs.

## 3. Git, Commits & PR Policy
- **No Unapproved PRs:** **Do NOT raise/open Pull Requests or merge/release without explicit human confirmation.**
- **Verify Before Reporting:** Run `tsc --noEmit`, `vite build`, and live/unit checks after final edits.
