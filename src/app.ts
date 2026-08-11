import express, { NextFunction, Request, Response } from 'express';
import { authRouter } from './routes/auth';
import { marketplaceRouter } from './routes/marketplace';
import { companyRouter } from './routes/company';
import { projectRouter } from './routes/project';

export const app = express();
// Document uploads are base64-encoded phone-camera photos, which routinely run
// 270KB-2MB — well over Express's 100kb default. The per-field cap enforced in
// POST /company/documents keeps individual images inside this envelope.
app.use(express.json({ limit: '10mb' }));

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/auth', authRouter);
app.use('/marketplace', marketplaceRouter);
app.use('/company', companyRouter);
app.use('/projects', projectRouter);

// Terminal error handler. Express 5 forwards rejected async handlers here, so
// without it a malformed request (or an unexpected throw) returns an HTML error
// page instead of the JSON shape every client on this API expects.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  // body-parser signals an oversized/malformed body with a 4xx status; surface
  // that as JSON rather than masking a client error as a server error.
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'payload_too_large' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'invalid_json' });
  }
  res.status(500).json({ error: 'internal_error' });
});
