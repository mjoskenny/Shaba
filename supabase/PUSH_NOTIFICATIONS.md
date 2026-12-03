# SHABA admin push notifications

The admin dashboard uses standard Web Push. To enable it in the linked Supabase project:

1. Generate a VAPID public/private key pair with the `web-push` CLI (`web-push generate-vapid-keys`).
2. Add these Edge Function secrets in Supabase Functions → Secrets (or with `supabase secrets set`):
   - `VAPID_PUBLIC_KEY` — public key returned by the generator.
   - `VAPID_PRIVATE_KEY` — private key returned by the generator. Keep it secret; never add it to frontend environment variables or commit it.
   - `VAPID_SUBJECT` — a contact URI such as `mailto:admin@shabacrafts.store`.
3. Deploy `make-server-16e069d6` after setting secrets.
4. Open `/admin` on each phone/browser, allow notifications, then choose **Phone alerts**. On iPhone/iPad, first add SHABA to the Home Screen and open the installed app; Web Push requires iOS/iPadOS 16.4 or newer.

The admin notification menu includes **Enable phone alerts**. The first activation registers the service worker, requests browser permission, and stores the device subscription in the existing service-role-only key-value table. The same control disables and removes that device subscription. The Edge Function sends generic lock-screen alerts for new orders, order changes, catalog/content/team changes, and accounting activity; detailed information stays in the authenticated in-app notification feed. Team alerts are owner-only, and other events are filtered against each teammate's current permissions. Expired push endpoints are cleaned up automatically.
