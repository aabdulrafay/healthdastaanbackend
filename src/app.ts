import express from 'express';
import cors from 'cors';

const authRouter = require('./routes/auth');
const phrRouter = require('./routes/phr');

const app = express();

app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (_req, res) => {
  res.status(200).send('The Project Health is Healthy');
});

// Mount authentication module routes
app.use('/auth', authRouter);
app.use('/api/auth', authRouter);

// Mount PHR screen feature routes
app.use('/api', phrRouter);
app.use('/phr', phrRouter);

// Global Error Handling Middleware
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled Application Error:', err);
  const status = err.statusCode || err.status || 500;
  res.status(status).json({
    status: 'error',
    message: err.message || 'Internal Server Error',
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack }),
  });
});

export default app;
