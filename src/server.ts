import 'dotenv/config';
import { app } from './app';
import { validateProductionEnv } from './config/validateEnv';

try {
  validateProductionEnv();
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}

const port = process.env.PORT ?? 4000;
app.listen(port, () => {
  console.log(`trustgrid-api listening on ${port}`);
});
