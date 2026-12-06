import { getSchemaPath } from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { ErrorResponseDto } from 'src/common/dto/api-response.dto';

const applicationToken: SchemaObject = {
  type: 'string',
  description: 'Limited 10-minute practitioner application credential',
};

const applicationErrorCodes = {
  pending: 'PRACTITIONER_NOT_APPROVED',
  rejected: 'PRACTITIONER_REJECTED',
};
const errorEnvelope = { $ref: getSchemaPath(ErrorResponseDto) };

export const loginForbiddenSchema: SchemaObject = {
  oneOf: [
    {
      allOf: [
        errorEnvelope,
        {
          type: 'object',
          not: {
            anyOf: [
              { properties: { errorCode: { enum: Object.values(applicationErrorCodes) } } },
              { required: ['applicationToken'] },
              { required: ['practitionerStatus'] },
              { required: ['rejectionReason'] },
            ],
          },
        },
      ],
    },
    ...(['pending', 'rejected'] as const).map((status): SchemaObject => ({
      allOf: [
        errorEnvelope,
        {
          type: 'object',
          required: ['applicationToken', 'practitionerStatus'],
          properties: {
            statusCode: { type: 'integer', enum: [403] },
            errorCode: { type: 'string', enum: [applicationErrorCodes[status]] },
            applicationToken,
            practitionerStatus: { type: 'string', enum: [status] },
            ...(status === 'rejected'
              ? {
                  rejectionReason: {
                    type: 'string',
                    description: 'Applicant-facing reason when available',
                  },
                }
              : {}),
          },
          not: {
            anyOf: [
              { required: ['accessToken'] },
              { required: ['refreshToken'] },
              ...(status === 'pending' ? [{ required: ['rejectionReason'] }] : []),
            ],
          },
        },
      ],
    })),
  ],
};

const verificationProperties: Record<string, SchemaObject> = {
  message: { type: 'string' },
  userId: { type: 'string' },
  roles: { type: 'array', items: { type: 'string' } },
};

export const verifyOtpSuccessSchema: SchemaObject = {
  oneOf: [
    {
      type: 'object',
      required: ['message', 'userId'],
      properties: {
        ...verificationProperties,
        organizationId: { type: 'string' },
      },
      additionalProperties: false,
    },
    {
      type: 'object',
      required: ['message', 'userId', 'applicationToken', 'practitionerStatus'],
      properties: {
        ...verificationProperties,
        applicationToken,
        practitionerStatus: {
          type: 'string',
          description: 'New applications are pending. Legacy verification reports the current status.',
        },
      },
      additionalProperties: false,
    },
  ],
};
