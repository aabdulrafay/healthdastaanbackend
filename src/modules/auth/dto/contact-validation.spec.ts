import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ForgotPasswordDto } from './forgot-password.dto';
import { LoginDto } from './login.dto';
import { ResendOtpDto } from './resend-otp.dto';
import { OtpPurpose, VerifyOtpDto } from './verify-otp.dto';

describe('contact identifier DTO validation', () => {
  it.each([
    ['0300-1234567', '+923001234567'],
    ['03001234567', '+923001234567'],
    ['+923001234567', '+923001234567'],
    [' Patient@Example.COM ', 'patient@example.com'],
    ['42101-1234567-1', '4210112345671'],
  ])('normalizes login identifier %s', async (input, expected) => {
    const dto = plainToInstance(LoginDto, {
      identifier: input,
      password: 'Password123!',
    });

    expect(dto.identifier).toBe(expected);
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects foreign phone numbers in login and password recovery', async () => {
    const login = plainToInstance(LoginDto, {
      identifier: '+14155550100',
      password: 'Password123!',
    });
    const recovery = plainToInstance(ForgotPasswordDto, {
      identifier: '+14155550100',
    });

    expect((await validate(login)).some((error) => error.property === 'identifier')).toBe(true);
    expect((await validate(recovery)).some((error) => error.property === 'identifier')).toBe(true);
  });

  it('normalizes verification channels and permits CNIC lookup for OTP resend', async () => {
    const verify = plainToInstance(VerifyOtpDto, {
      identifier: '0300-1234567',
      code: '123456',
      channel: 'phone',
      purpose: OtpPurpose.VERIFY_ACCOUNT,
    });
    const resend = plainToInstance(ResendOtpDto, {
      identifier: '42101-1234567-1',
      channel: 'email',
      purpose: OtpPurpose.VERIFY_ACCOUNT,
    });

    expect(verify.identifier).toBe('+923001234567');
    expect(resend.identifier).toBe('4210112345671');
    expect(await validate(verify)).toHaveLength(0);
    expect(await validate(resend)).toHaveLength(0);
  });
});
