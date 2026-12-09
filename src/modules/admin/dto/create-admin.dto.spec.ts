import { validate } from 'class-validator';
import { AdminRole } from '@prisma/client';
import { CreateAdminDto } from './create-admin.dto';

describe('CreateAdminDto', () => {
  it('rejects admin creation without a full name', async () => {
    const dto = Object.assign(new CreateAdminDto(), {
      email: 'admin@example.test',
      password: 'Password123!',
      roles: [AdminRole.support_admin],
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'fullName')).toBe(true);
  });
});
