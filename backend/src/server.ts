import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { pool, waitForDatabase } from './config/db';
import authRoutes from './routes/auth';
import adminRoutes from './routes/admin';
import catalogRoutes from './routes/catalog';
import productRoutes from './routes/products';
import inventoryRoutes from './routes/inventory';
import warehouseRoutes from './routes/warehouse';
import promotionRoutes from './routes/promotions';
import orderRoutes from './routes/orders';
import rentalRoutes from './routes/rentals';
import shiftRoutes from './routes/shifts';
import shipmentRoutes from './routes/shipments';
import accountingRoutes from './routes/accounting';
import csRoutes from './routes/cs';
import loyaltyRoutes from './routes/loyalty';
import posRoutes from './routes/pos';
import aiRoutes from './routes/ai';
import analyticsRoutes from './routes/analytics';
import dashboardRoutes from './routes/dashboard';

const app = express();

app.use(
  cors({
    origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(','),
    credentials: true,
  })
);
app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', service: 'lac-viet-smart-retail-backend', db: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', db: (err as Error).message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/products', productRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/warehouse', warehouseRoutes);
app.use('/api/promotions', promotionRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/rentals', rentalRoutes);
app.use('/api/shifts', shiftRoutes);
app.use('/api/shipments', shipmentRoutes);
app.use('/api/accounting', accountingRoutes);
app.use('/api/cs', csRoutes);
app.use('/api/loyalty', loyaltyRoutes);
app.use('/api/pos', posRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint không tồn tại.' });
});

async function bootstrap() {
  await waitForDatabase();
  app.listen(env.port, '0.0.0.0', () => {
    console.log(`[API] Lạc Việt Smart Retail Backend running on http://0.0.0.0:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[FATAL] Failed to start backend:', err);
  process.exit(1);
});
