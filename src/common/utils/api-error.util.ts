import catalogue = require('../../../docs/03-api/error-codes.json');

const errors = new Map(catalogue.codes.map((entry) => [entry.code, entry]));

export function errorEntry(code: string) {
  return errors.get(code);
}

export function isErrorCodeForStatus(code: string, status: number): boolean {
  const entry = errorEntry(code);
  return entry?.httpStatus === status || entry?.additionalHttpStatuses?.includes(status) === true;
}

export function safeRequestId(value: unknown): string | undefined {
  const identityNumber = /(?:^|\D)(?:\d{5}-\d{7}-\d|(?:0|92)\d{10}|\d{13})(?:$|\D)/;
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(value) && !identityNumber.test(value)
    ? value
    : undefined;
}
