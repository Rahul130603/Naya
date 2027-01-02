import type { NextFunction, Request, Response } from 'express';

// Run before static assets and the SPA fallback so sensitive paths never return files.
export function blockSensitiveFiles(req: Request, res: Response, next: NextFunction) {
  let pathname: string;
  try { pathname = decodeURIComponent(req.path).replace(/\\/g, '/'); }
  catch { res.status(400).end(); return; }
  const blocked = pathname.split('/').some(part =>
    /^\.(?:env(?:\..*)?|git|aws|ssh|codex|agents)$/i.test(part)
    || /\.(?:pem|key|p12|pfx)$/i.test(part));
  if (blocked) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ message: 'Not found.', code: 'NOT_FOUND' });
    return;
  }
  next();
}
