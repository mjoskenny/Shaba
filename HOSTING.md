# Hosting and release checklist

## Static storefront

1. The production site is hosted on Vercel. `vercel.json` configures SPA deep-link rewrites, security headers, and route-specific cache rules. `public/_headers` and `public/_redirects` remain for static hosts that support those files; Vercel does not apply them.
2. The storefront defaults to its public SHABA Supabase URL and anon key, so a Vercel build works without extra environment setup. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build-time variables only when deploying against a different Supabase project, then run `pnpm install --frozen-lockfile` and `pnpm run check`.
3. Deploy the generated `dist/` directory (or let Vercel build it from this repository). The Vercel rewrite enables React Router deep links; the header rules set a restrictive CSP, common security headers, immutable asset caching, and no-store for admin routes.
4. If using a custom Supabase hostname or a different font provider, update the CSP in `public/_headers` to allow only the required origins. Verify the policy in browser devtools after deployment.
5. Confirm that `/admin` and product deep links load directly and that the response headers are present on both the root page and deep links.

The `VITE_SUPABASE_ANON_KEY` is a public client key and will be visible in browser assets. Never put a Supabase service-role key, VAPID private key, or other server secret in a `VITE_*` variable or static-host build variable. Configure server-only secrets in the Supabase Edge Function environment.

## Supabase release checks

- Apply and review every migration against the intended project; verify RLS and storage policies in the Supabase dashboard.
- Confirm the `shaba-media` bucket's public-read behavior is intentional; uploads remain server-authorized and limited to recognized image/video signatures.
- Set `ADMIN_EMAILS`, Supabase function secrets, and production `ALLOWED_ORIGINS` deliberately. Keep `ALLOWED_ORIGINS` to exact production origins.
- Enable email confirmation and MFA for owner/admin accounts, review Auth rate limits, and check that the owner allowlist and any owner-grant migration target the intended account.
- After deploy, test published and unpublished product/journal routes, uploads, authenticated admin actions, and CORS from an allowed and a disallowed origin.
- Review Supabase logs and the platform's rate limiting, backup, and alerting controls before accepting orders.
