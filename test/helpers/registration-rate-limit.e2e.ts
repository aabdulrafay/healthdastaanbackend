import { INestApplication } from '@nestjs/common';
import { RequestHandler } from 'express';

const REGISTRATION_PATHS = new Set([
  '/v1/auth/register/patient',
  '/v1/auth/register/practitioner',
  '/v1/organizations/register',
]);

let nextClientIp = 0;

export function configureE2ERegistrationClientIps(app: INestApplication): void {
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.set('trust proxy', true);

  const assignSyntheticClientIp: RequestHandler = (req, _res, next) => {
    if (
      req.method === 'POST' &&
      REGISTRATION_PATHS.has(req.path) &&
      !req.headers['x-forwarded-for']
    ) {
      const currentIp = nextClientIp++;
      req.headers['x-forwarded-for'] =
        `198.18.${Math.floor(currentIp / 254) % 2}.${(currentIp % 254) + 1}`;
    }
    next();
  };

  app.use(assignSyntheticClientIp);
}
