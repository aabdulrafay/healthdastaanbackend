import { of } from 'rxjs';
import { PayloadNormalizationInterceptor } from './payload-normalization.interceptor';
import { SanitizeLogInterceptor } from './sanitize-log.interceptor';

describe('Security Interceptors', () => {
  describe('PayloadNormalizationInterceptor', () => {
    let interceptor: PayloadNormalizationInterceptor;

    beforeEach(() => {
      interceptor = new PayloadNormalizationInterceptor();
    });

    it('should strip empty strings and nulls from request body', (done) => {
      const mockReq = {
        body: {
          fullName: '  Dr. Fatima Tariq  ',
          phone: '',
          department: null,
          nested: {
            valid: ' value ',
            blank: '',
          },
        },
      };

      const mockContext: any = {
        switchToHttp: () => ({
          getRequest: () => mockReq,
        }),
      };

      const mockCallHandler: any = {
        handle: () => of('success'),
      };

      interceptor.intercept(mockContext, mockCallHandler).subscribe((result) => {
        expect(result).toBe('success');
        expect(mockReq.body).toEqual({
          fullName: 'Dr. Fatima Tariq',
          nested: {
            valid: 'value',
          },
        });
        done();
      });
    });
  });

  describe('SanitizeLogInterceptor', () => {
    it('should redact sensitive keys and mask CNIC, phone numbers, and bearer tokens', () => {
      const payload = {
        email: 'user@healthdastaan.com',
        password: 'SecretPassword123!',
        token: 'eyJh...',
        authorization: 'Bearer secret_access_token_jwt',
        patient: {
          cnic: '42101-1234567-1',
          phone: '+923001234567',
        },
      };

      const sanitized = SanitizeLogInterceptor.sanitize(payload);

      expect(sanitized.password).toBe('[REDACTED]');
      expect(sanitized.token).toBe('[REDACTED]');
      expect(sanitized.authorization).toBe('[REDACTED]');
      expect(sanitized.patient.cnic).toBe('42101-*******-1');
      expect(sanitized.patient.phone).toBe('+92300*****67');
      expect(sanitized.email).toBe('user@healthdastaan.com');
    });
  });
});

