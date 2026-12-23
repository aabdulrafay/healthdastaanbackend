import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { VITAL_RANGE_PROPOSALS } from 'src/config/domain-proposals';

type VitalObservationInput = {
  category: string;
  code: string;
  valueNumeric?: number | null;
  unit?: string | null;
  unitCode?: string | null;
  components?: unknown;
  effectiveTime?: string | Date | null;
};

type NormalizedVitalObservation = {
  valueNumeric: number | null;
  unit: string | null;
  unitCode: string | null;
  components?: Prisma.InputJsonValue;
  effectiveTime: Date;
};

function invalid(field: string, errorCode: string, message: string): never {
  throw new BadRequestException({
    errorCode,
    field,
    message,
    errors: [{ field, errorCode, message }],
  });
}

function numericValue(value: unknown, field: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    invalid(field, 'VITAL_VALUE_INVALID', 'A finite numeric measurement is required.');
  }
  return parsed;
}

function checkRange(value: number, min: number, max: number, field: string): void {
  if (value < min || value > max) {
    invalid(field, 'VITAL_VALUE_OUT_OF_RANGE', `Measurement must be between ${min} and ${max}.`);
  }
}

function jsonInput(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  let serialized: string | undefined;
  try {
    serialized = JSON.stringify(value);
  } catch {
    invalid('components', 'VITAL_VALUE_INVALID', 'Observation components must be valid JSON.');
  }
  if (serialized === undefined) {
    invalid('components', 'VITAL_VALUE_INVALID', 'Observation components must be valid JSON.');
  }
  return JSON.parse(serialized) as Prisma.InputJsonValue;
}

function getBloodPressureComponent(
  components: unknown,
  name: 'systolic' | 'diastolic',
  code: '8480-6' | '8462-4',
): { value: number; unit?: string } {
  if (Array.isArray(components)) {
    const component = components.find(
      (item) => item && typeof item === 'object' && (item as Record<string, unknown>).code === code,
    ) as Record<string, unknown> | undefined;
    if (component) {
      return {
        value: numericValue(component.valueNumeric ?? component.value, `components.${name}`),
        unit: typeof component.unit === 'string' ? component.unit : undefined,
      };
    }
  } else if (components && typeof components === 'object') {
    const component = (components as Record<string, unknown>)[name];
    if (component && typeof component === 'object') {
      const data = component as Record<string, unknown>;
      return {
        value: numericValue(data.valueNumeric ?? data.value, `components.${name}`),
        unit: typeof data.unit === 'string' ? data.unit : undefined,
      };
    }
  }
  invalid(`components.${name}`, 'VITAL_VALUE_INVALID', `The ${name} blood pressure value is required.`);
}

export function normalizeVitalObservation(
  input: VitalObservationInput,
  dateOfBirth?: Date | null,
): NormalizedVitalObservation {
  const category = input.category.toLowerCase().replace(/_/g, '-');
  const isGlucoseVital = input.code === '2339-0';
  if (category !== 'vital-signs' && !isGlucoseVital) {
    const effectiveTime = input.effectiveTime ? new Date(input.effectiveTime) : new Date();
    return {
      valueNumeric: input.valueNumeric ?? null,
      unit: input.unit ?? null,
      unitCode: input.unitCode ?? null,
      components: jsonInput(input.components),
      effectiveTime,
    };
  }

  const effectiveTime = input.effectiveTime ? new Date(input.effectiveTime) : new Date();
  if (!Number.isFinite(effectiveTime.getTime())) {
    invalid('effectiveTime', 'VITAL_MEASUREMENT_TIME_INVALID', 'Measurement time must be a valid date.');
  }
  if (effectiveTime.getTime() > Date.now()) {
    invalid('effectiveTime', 'VITAL_MEASUREMENT_TIME_INVALID', 'Measurement time cannot be in the future.');
  }
  if (dateOfBirth && effectiveTime.getTime() < dateOfBirth.getTime()) {
    invalid('effectiveTime', 'VITAL_MEASUREMENT_TIME_INVALID', 'Measurement time cannot be before date of birth.');
  }

  if (input.code === '85354-9') {
    const systolic = getBloodPressureComponent(input.components, 'systolic', '8480-6');
    const diastolic = getBloodPressureComponent(input.components, 'diastolic', '8462-4');
    checkRange(
      systolic.value,
      VITAL_RANGE_PROPOSALS.systolic.min,
      VITAL_RANGE_PROPOSALS.systolic.max,
      'components.systolic',
    );
    checkRange(
      diastolic.value,
      VITAL_RANGE_PROPOSALS.diastolic.min,
      VITAL_RANGE_PROPOSALS.diastolic.max,
      'components.diastolic',
    );
    if (systolic.value <= diastolic.value) {
      invalid('components', 'BLOOD_PRESSURE_INVALID', 'Systolic pressure must be greater than diastolic pressure.');
    }
    if (
      [systolic.unit, diastolic.unit, input.unit, input.unitCode]
        .filter(Boolean)
        .some((unit) => !['mmHg', 'mm[Hg]'].includes(unit as string))
    ) {
      invalid('unitCode', 'VITAL_UNIT_INVALID', 'Blood pressure must use mmHg.');
    }
    return {
      valueNumeric: null,
      unit: 'mmHg',
      unitCode: 'mm[Hg]',
      components: [
        { code: '8480-6', valueNumeric: systolic.value, unit: 'mmHg', unitCode: 'mm[Hg]' },
        { code: '8462-4', valueNumeric: diastolic.value, unit: 'mmHg', unitCode: 'mm[Hg]' },
      ],
      effectiveTime,
    };
  }

  const value = numericValue(input.valueNumeric, 'valueNumeric');
  const unit = input.unit?.trim();
  const unitCode = input.unitCode?.trim();
  let normalizedValue = value;
  let normalizedUnit: string;
  let normalizedUnitCode: string;
  let min: number;
  let max: number;

  switch (input.code) {
    case '8480-6':
      min = VITAL_RANGE_PROPOSALS.systolic.min;
      max = VITAL_RANGE_PROPOSALS.systolic.max;
      normalizedUnit = VITAL_RANGE_PROPOSALS.systolic.unit;
      normalizedUnitCode = VITAL_RANGE_PROPOSALS.systolic.unitCode;
      if (unit && !['mmHg', 'mm[Hg]'].includes(unit)) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Systolic pressure must use mmHg.');
      }
      break;
    case '8462-4':
      min = VITAL_RANGE_PROPOSALS.diastolic.min;
      max = VITAL_RANGE_PROPOSALS.diastolic.max;
      normalizedUnit = VITAL_RANGE_PROPOSALS.diastolic.unit;
      normalizedUnitCode = VITAL_RANGE_PROPOSALS.diastolic.unitCode;
      if (unit && !['mmHg', 'mm[Hg]'].includes(unit)) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Diastolic pressure must use mmHg.');
      }
      break;
    case '8867-4':
      min = VITAL_RANGE_PROPOSALS.pulse.min;
      max = VITAL_RANGE_PROPOSALS.pulse.max;
      normalizedUnit = VITAL_RANGE_PROPOSALS.pulse.unit;
      normalizedUnitCode = VITAL_RANGE_PROPOSALS.pulse.unitCode;
      if (unit && !['/min', '{beats}/min', 'bpm'].includes(unit)) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Pulse must use beats per minute.');
      }
      break;
    case '8310-5': {
      normalizedUnit = VITAL_RANGE_PROPOSALS.temperature.unit;
      normalizedUnitCode = VITAL_RANGE_PROPOSALS.temperature.unitCode;
      const fahrenheit = unitCode === '[degF]' || ['°f', 'f', 'fahrenheit'].includes((unit || '').toLowerCase());
      if (unitCode && !['Cel', '[degF]'].includes(unitCode)) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Temperature must use Celsius or Fahrenheit.');
      }
      if (unit && !['cel', '°c', 'c', 'celsius', '°f', 'f', 'fahrenheit'].includes(unit.toLowerCase())) {
        invalid('unit', 'VITAL_UNIT_INVALID', 'Temperature must use Celsius or Fahrenheit.');
      }
      if (
        unitCode === 'Cel' &&
        ['°f', 'f', 'fahrenheit'].includes((unit || '').toLowerCase())
      ) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Temperature units cannot conflict.');
      }
      if (fahrenheit) normalizedValue = (value - 32) * 5 / 9;
      min = VITAL_RANGE_PROPOSALS.temperature.min;
      max = VITAL_RANGE_PROPOSALS.temperature.max;
      break;
    }
    case '59408-5':
      min = VITAL_RANGE_PROPOSALS.oxygenSaturation.min;
      max = VITAL_RANGE_PROPOSALS.oxygenSaturation.max;
      normalizedUnit = VITAL_RANGE_PROPOSALS.oxygenSaturation.unit;
      normalizedUnitCode = VITAL_RANGE_PROPOSALS.oxygenSaturation.unitCode;
      if ((unit && unit !== '%') || (unitCode && unitCode !== '%')) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Oxygen saturation must use percent.');
      }
      break;
    case '2339-0':
      min = VITAL_RANGE_PROPOSALS.glucose.min;
      max = VITAL_RANGE_PROPOSALS.glucose.max;
      normalizedUnit = VITAL_RANGE_PROPOSALS.glucose.unit;
      normalizedUnitCode = VITAL_RANGE_PROPOSALS.glucose.unitCode;
      if ((unit && unit !== 'mg/dL') || (unitCode && unitCode !== 'mg/dL')) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Blood glucose must use mg/dL.');
      }
      break;
    case '29463-7':
      min = VITAL_RANGE_PROPOSALS.weight.min;
      max = VITAL_RANGE_PROPOSALS.weight.max;
      normalizedUnit = VITAL_RANGE_PROPOSALS.weight.unit;
      normalizedUnitCode = VITAL_RANGE_PROPOSALS.weight.unitCode;
      if ((unit && unit !== 'kg') || (unitCode && unitCode !== 'kg')) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Weight must use kilograms.');
      }
      break;
    case '8302-2':
      min = VITAL_RANGE_PROPOSALS.height.min;
      max = VITAL_RANGE_PROPOSALS.height.max;
      normalizedUnit = VITAL_RANGE_PROPOSALS.height.unit;
      normalizedUnitCode = VITAL_RANGE_PROPOSALS.height.unitCode;
      if ((unit && unit !== 'cm') || (unitCode && unitCode !== 'cm')) {
        invalid('unitCode', 'VITAL_UNIT_INVALID', 'Height must use centimeters.');
      }
      break;
    default:
      if (input.valueNumeric !== undefined && input.valueNumeric !== null) {
        invalid('code', 'VITAL_CODE_UNSUPPORTED', 'A supported LOINC vital-sign code is required.');
      }
      return {
        valueNumeric: value,
        unit: unit ?? null,
        unitCode: unitCode ?? null,
        components: jsonInput(input.components),
        effectiveTime,
      };
  }

  checkRange(normalizedValue, min, max, 'valueNumeric');
  return {
    valueNumeric: normalizedValue,
    unit: normalizedUnit,
    unitCode: normalizedUnitCode,
    components: jsonInput(input.components),
    effectiveTime,
  };
}
