<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Page organization

Keep `app/pages/` flat with the page implementations `dashboard.tsx`, `manage-tenants.tsx`, `agent-config.tsx`, `tokens.tsx`, and `modules.tsx`. Use PascalCase default component names (`DashboardPage`, `ManageTenantsPage`, `AgentConfigPage`, `TokensPage`, `ModulesPage`). Put reusable UI in `app/components/`.

Do not add route wrappers or subfolders inside `app/pages/`. Preserve existing URLs with `next.config.ts` rewrites, and keep `app/common/lib/routes.ts` aliases in sync with those destinations.

## Shared application code

Keep the root layout, page router, fonts, and shared libraries directly in `app/common/`. Use this ordinary folder name without parentheses or bracketed subfolders. Public URLs rewrite internally to `/common?view=<page-name>`.

- `layout.tsx`: the root layout (`RootLayout`).
- `page-router.tsx`: the page selection implementation (`PageRouter`) and metadata, using the internal `view` query parameter.
- Keep the router's URL-dependent page selection in an async child below a page-level Suspense boundary. A boundary in the shared layout does not cover client navigation below that layout.
- `page.tsx`: the required Next.js route entry; only re-export the router and metadata from `page-router.tsx`.
- `fonts/`: local font assets, using lowercase kebab-case filenames.
- `lib/`: shared helpers, hooks, and localization.

Keep Next.js's reserved `page.tsx` and `layout.tsx` filenames. Use lowercase kebab-case for other files and folders, and PascalCase for React component names. Do not create duplicate layout or routing wrappers outside `common`. Keep query-dependent rendering and the language provider inside the root layout's Suspense boundary so persisted language preferences are applied after that content hydrates.
