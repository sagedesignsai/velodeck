import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = 'velodeck_guest_ai_turns';

function sign(count: number): string {
  const secret =
    process.env.BETTER_AUTH_SECRET ??
    process.env.AUTH_SECRET ??
    'velodeck-local-guest-quota';
  return createHmac('sha256', secret).update(String(count)).digest('hex');
}

export function readGuestTurnCount(cookieHeader: string | null): number {
  const token = cookieHeader
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`))
    ?.slice(COOKIE_NAME.length + 1);
  if (!token) return 0;
  const [countValue, signature] = token.split('.');
  const count = Number(countValue);
  if (
    !Number.isInteger(count) ||
    count < 0 ||
    count > 2 ||
    !signature ||
    !/^[a-f\d]{64}$/i.test(signature)
  ) {
    return 0;
  }
  const expected = Buffer.from(sign(count), 'hex');
  const received = Buffer.from(signature, 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received)
    ? count
    : 0;
}

export function createGuestTurnCookie(count: number, secure: boolean): string {
  const normalized = Math.max(0, Math.min(2, Math.floor(count)));
  return [
    `${COOKIE_NAME}=${normalized}.${sign(normalized)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=86400',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}
