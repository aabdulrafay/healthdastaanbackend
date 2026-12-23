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

  it('validates all seven vital types and array blood pressure components', () => {
    const bp = normalizeVitalObservation({
      category: 'vital_signs',
      code: '85354-9',
      components: [
        { code: '8480-6', value: 118, unit: 'mmHg' },
        { code: '8462-4', valueNumeric: 76, unit: 'mmHg' },
      ],
    });
    expect(bp.components).toEqual([
      { code: '8480-6', valueNumeric: 118, unit: 'mmHg', unitCode: 'mm[Hg]' },
      { code: '8462-4', valueNumeric: 76, unit: 'mmHg', unitCode: 'mm[Hg]' },
    ]);

    for (const sample of [
      { category: 'vital_signs', code: '8867-4', valueNumeric: 72, unit: 'bpm', unitCode: '/min' },
      { category: 'laboratory', code: '2339-0', valueNumeric: 95, unit: 'mg/dL', unitCode: 'mg/dL' },
      { category: 'vital_signs', code: '8310-5', valueNumeric: 37, unit: '°C', unitCode: 'Cel' },
      { category: 'vital_signs', code: '59408-5', valueNumeric: 98, unit: '%', unitCode: '%' },
      { category: 'vital_signs', code: '29463-7', valueNumeric: 70, unit: 'kg', unitCode: 'kg' },
      { category: 'vital_signs', code: '8302-2', valueNumeric: 170, unit: 'cm', unitCode: 'cm' },
    ]) {
      const normalized = normalizeVitalObservation(sample);
      expect(normalized.valueNumeric).toBe(sample.valueNumeric);
    }
  });

  it('rejects systolic <= diastolic and out-of-range blood glucose', () => {
    expect(() =>
      normalizeVitalObservation({
        category: 'vital_signs',
        code: '85354-9',
        components: [
          { code: '8480-6', valueNumeric: 80, unit: 'mmHg' },
          { code: '8462-4', valueNumeric: 90, unit: 'mmHg' },
        ],
      }),
    ).toThrow();

    expect(() =>
      normalizeVitalObservation({
        category: 'laboratory',
        code: '2339-0',
        valueNumeric: 900,
        unit: 'mg/dL',
        unitCode: 'mg/dL',
      }),
    ).toThrow();
  });
});
