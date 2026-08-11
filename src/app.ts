import express from 'express';
import { authRouter } from './routes/auth';
import { marketplaceRouter } from './routes/marketplace';
import { companyRouter } from './routes/company';

export const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/auth', authRouter);
app.use('/marketplace', marketplaceRouter);
app.use('/company', companyRouter);
