import { NextApiRequest, NextApiResponse } from 'next';
import { createSessionValue, sessionCookieHeader } from '@/lib/session';

function matches(input: unknown, expected: string | undefined): boolean {
  return typeof input === 'string' && !!expected && input === expected;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const { username, password } = req.body ?? {};
  const ok =
    matches(username, process.env.ADMIN_USERNAME) &&
    matches(password, process.env.ADMIN_PASSWORD);
  if (!ok) {
    return res.status(401).json({ message: 'Nume de utilizator sau parolă incorectă' });
  }

  const session = await createSessionValue();
  if (!session) {
    console.error('[api/auth] ADMIN_SESSION_SECRET is missing or shorter than 32 characters.');
    return res.status(500).json({ message: 'Autentificarea nu este configurată pe server.' });
  }

  res.setHeader('Set-Cookie', sessionCookieHeader(session));
  return res.status(200).json({ success: true });
}
