import { validate } from 'class-validator';
import {
  IsStrongPassword,
  RequireAtLeastOne,
  IsPastDate,
} from './index';

@RequireAtLeastOne(['email', 'phone'])
@RequireAtLeastOne(['fullName', 'givenName'])
class TestUserRegistrationDto {
  email?: string;
  phone?: string;
  fullName?: string;
  givenName?: string;

  @IsStrongPassword()
  password?: string;

  @IsPastDate(125)
  dateOfBirth?: string;
}

describe('Custom Validation Decorators', () => {
  describe('IsStrongPassword', () => {
    it('should reject passwords shorter than 8 characters', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'Ab1!xyz'; // 7 chars

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'password')).toBe(true);
    });

    it('should reject passwords without uppercase letter', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'password123!';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'password')).toBe(true);
    });

    it('should reject passwords without a number', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'PasswordSecret!';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'password')).toBe(true);
    });

    it('should reject passwords without a special character', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'Password123';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'password')).toBe(true);
    });

    it('should accept strong passwords meeting all requirements', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'SecurePass123!';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'password')).toBe(false);
    });
  });

  describe('RequireAtLeastOne', () => {
    it('should fail when neither email nor phone is provided', async () => {
      const dto = new TestUserRegistrationDto();
      dto.fullName = 'Test User';
      dto.password = 'SecurePass123!';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'email_or_phone')).toBe(true);
    });

    it('should fail when neither fullName nor givenName is provided', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.password = 'SecurePass123!';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'fullName_or_givenName')).toBe(true);
    });

    it('should pass when email and fullName are provided', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'SecurePass123!';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'email_or_phone')).toBe(false);
      expect(errors.some((e) => e.property === 'fullName_or_givenName')).toBe(false);
    });

    it('should pass when phone and givenName are provided', async () => {
      const dto = new TestUserRegistrationDto();
      dto.phone = '+923001234567';
      dto.givenName = 'Ahmed';
      dto.password = 'SecurePass123!';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'email_or_phone')).toBe(false);
      expect(errors.some((e) => e.property === 'fullName_or_givenName')).toBe(false);
    });
  });

  describe('IsPastDate', () => {
    it('should reject future dates', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'SecurePass123!';
      dto.dateOfBirth = '2099-01-01';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'dateOfBirth')).toBe(true);
    });

    it('should reject dates older than maxYears (125 years ago)', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'SecurePass123!';
      dto.dateOfBirth = '1850-01-01';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'dateOfBirth')).toBe(true);
    });

    it('should accept valid past dates of birth', async () => {
      const dto = new TestUserRegistrationDto();
      dto.email = 'test@example.com';
      dto.fullName = 'Test User';
      dto.password = 'SecurePass123!';
      dto.dateOfBirth = '1995-08-14';

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'dateOfBirth')).toBe(false);
    });
  });
});

