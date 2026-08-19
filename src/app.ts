import express from 'express';
// @ts-ignore
import authRouter from './routes/auth';

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (_req, res) => {
  res.status(200).send('The Project Health is Healthy');
});

// Mount authentication module routes
app.use('/auth', authRouter);
app.use('/api/auth', authRouter);

export default app;
