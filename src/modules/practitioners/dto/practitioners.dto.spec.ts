import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdatePractitionerProfileDto } from './practitioners.dto';

describe('UpdatePractitionerProfileDto fee validation', () => {
  it('validates day and night fees as PKR amounts together', async () => {
    const dto = plainToInstance(UpdatePractitionerProfileDto, {
      feeAmount: 0,
      feeNightAmount: 50000,
      feeCurrency: 'pkr',
    });

    expect(dto.feeCurrency).toBe('PKR');
    expect(await validate(dto)).toHaveLength(0);
  });

  it.each([
    [{ feeAmount: 10.5 }, 'feeAmount'],
    [{ feeNightAmount: 50001 }, 'feeNightAmount'],
    [{ feeCurrency: 'USD' }, 'feeCurrency'],
    [{ feeAmount: null }, 'feeAmount'],
  ])('rejects invalid pair values %j', async (values, property) => {
    const dto = plainToInstance(UpdatePractitionerProfileDto, values);
    const errors = await validate(dto);

    expect(errors.some((error) => error.property === property)).toBe(true);
  });
});
