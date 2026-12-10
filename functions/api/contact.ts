// Cloudflare Pages Function: POST /api/contact.
// Requires the secret RESEND_API_KEY, the variable CONTACT_TO (recipient) and the KV binding
// CONTACT_RATE_LIMIT. CONTACT_FROM optionally overrides the sender.
import { handleContact, type ContactEnv } from '../../src/lib/contact/handler';

export const onRequestPost = ({ request, env }: { request: Request; env: ContactEnv }) => handleContact(request, env);
