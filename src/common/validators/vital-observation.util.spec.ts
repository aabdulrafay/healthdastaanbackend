import { normalizeVitalObservation } from './vital-observation.util';

describe('normalizeVitalObservation', () => {
  it('converts Fahrenheit to Celsius and stores UCUM units', () => {
    const result = normalizeVitalObservation({
      category: 'vital-signs',
      code: '8310-5',
      valueNumeric: 98.6,
      unit: '°F',
      unitCode: '[degF]',
    });

    expect(result.valueNumeric).toBeCloseTo(37);
    expect(result.unit).toBe('Cel');
    expect(result.unitCode).toBe('Cel');
  });

  it('validates paired blood pressure and emits FHIR-compatible components', () => {
    const result = normalizeVitalObservation({
      category: 'vital-signs',
      code: '85354-9',
      components: {
        systolic: { value: 120, unit: 'mmHg' },
        diastolic: { value: 80, unit: 'mmHg' },
      },
    });

    expect(result.components).toEqual([
      { code: '8480-6', valueNumeric: 120, unit: 'mmHg', unitCode: 'mm[Hg]' },
      { code: '8462-4', valueNumeric: 80, unit: 'mmHg', unitCode: 'mm[Hg]' },
    ]);
  });

  it('rejects impossible values, future timestamps, and measurements before date of birth', () => {
    expect(() =>
      normalizeVitalObservation({
        category: 'vital-signs',
        code: '8867-4',
        valueNumeric: 251,
      }),
    ).toThrow();

    expect(() =>
      normalizeVitalObservation({
        category: 'vital-signs',
        code: '8867-4',
        valueNumeric: 80,
        effectiveTime: new Date(Date.now() + 60_000),
      }),
    ).toThrow();

    expect(() =>
      normalizeVitalObservation(
        {
          category: 'vital-signs',
          code: '8867-4',
          valueNumeric: 80,
          effectiveTime: '2000-01-01T00:00:00Z',
        },
        new Date('2001-01-01T00:00:00Z'),
      ),
    ).toThrow();
  });
});
