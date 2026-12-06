# הכספים של ישי ונועה

Household finance site: net worth, income vs. expenses by category against monthly goals, Noa's business, and a review queue for possible duplicates.

- **Stack:** Next.js (App Router, RTL Hebrew) · Supabase (Postgres + magic-link auth, RLS limited to `allowed_users`) · Vercel
- **Data:** Base44 history (to Aug–Sep 2026) seeded into Supabase; Financy Open Banking API syncs daily via a private Vercel Schedule (`app/api/sync`).
- **Privacy:** no financial data in git (`data/` is ignored). No account numbers or national IDs are stored.

## Environment variables (Vercel)
See `.env.example`. `SUPABASE_SECRET_KEY` and the `FINANCY_*` values are server-only.
