import type { VercelRequest, VercelResponse } from '@vercel/node';

export default function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');

  const country = String(req.headers['x-vercel-ip-country'] || 'Egypt').slice(0, 64);
  const city = String(req.headers['x-vercel-ip-city'] || 'Cairo').slice(0, 64);
  const timezone = String(req.headers['x-vercel-ip-timezone'] || 'Africa/Cairo').slice(0, 64);

  res.status(200).json({
    timezone,
    country,
    city,
    source: 'vercel-edge',
  });
}
