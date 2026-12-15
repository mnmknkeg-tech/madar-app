/**
 * Panel (رَي) SSO handshake — Express twin of the Cloudflare worker's
 * handleSsoVerify (worker/worker.ts). Verifies the short-lived HS256 token
 * signed with the shared APPS_SSO_SECRET and answers the exact contract
 * components/auth/PanelSso.tsx expects: {ok, shopId, shopName, dashboardUserId}.
 */
import crypto from 'node:crypto';
import type { Request, Response } from 'express';

const SSO_ERRORS: Record<string, string> = {
  malformed_token: 'التوكن غير صالح',
  invalid_signature: 'التوكن غير موثوق — تأكد من تطابق APPS_SSO_SECRET على الخادمين',
  expired_token: 'انتهت صلاحية رابط الفتح — أرجِح افتح التطبيق من اللوحة مرة أخرى',
  bad_audience: 'التوكن غير مخصص لهذا التطبيق',
  sso_not_configured: 'تسجيل الدخول الموحد غير مضبوط على الخادم بعد',
};

export function verifyPanelToken(
  token: string
): { ok: boolean; reason?: string; claims?: Record<string, unknown> } {
  const secret = process.env.APPS_SSO_SECRET || '';
  if (!secret) return { ok: false, reason: 'sso_not_configured' };
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { ok: false, reason: 'malformed_token' };
  }
  const [head64, claims64, sig64] = parts;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${head64}.${claims64}`)
    .digest('base64url');
  const got = Buffer.from(sig64, 'base64url');
  const want = Buffer.from(expected, 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) {
    return { ok: false, reason: 'invalid_signature' };
  }
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(claims64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'bad_claims' };
  }
  if (typeof claims !== 'object' || claims === null) {
    return { ok: false, reason: 'bad_claims' };
  }
  const now = Math.floor(Date.now() / 1000);
  if (Number(claims.exp) < now) return { ok: false, reason: 'expired_token' };
  if (String(claims.aud || '') !== (process.env.PANEL_SSO_AUD || 'external-apps')) {
    return { ok: false, reason: 'bad_audience' };
  }
  return { ok: true, claims };
}

export function handleSsoVerify(req: Request, res: Response): void {
  const body = req.body as { token?: unknown } | undefined;
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!token) {
    res.status(400).json({ error: 'التوكن مفقود — افتح مدار من لوحة المتجر' });
    return;
  }
  const verdict = verifyPanelToken(token);
  if (!verdict.ok || !verdict.claims) {
    res
      .status(verdict.reason === 'expired_token' ? 401 : 400)
      .json({
        error: SSO_ERRORS[verdict.reason || ''] || 'التوكن غير صالح',
        reason: verdict.reason,
      });
    return;
  }
  const claims = verdict.claims;
  const shopId = String(claims.shopId || '').trim();
  const shopName = String(claims.shopName || '').trim();
  if (!shopId) {
    res.status(400).json({ error: 'التوكن لا يحتوي على معرف المتجر' });
    return;
  }
  res.json({ ok: true, shopId, shopName, dashboardUserId: String(claims.sub || '') });
}
