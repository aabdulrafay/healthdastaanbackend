import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { ResponseObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { buildOpenApiDocument } from 'src/swagger.config';
import { OrganizationsService } from '../organizations/organizations.service';
import { FeatureFlagsGuard } from '../feature-flags';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { MfaVerifiedGuard } from 'src/common/guards/mfa-verified.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('Practitioner application OpenAPI contract', () => {
  let app: INestApplication;
  let document: ReturnType<typeof buildOpenApiDocument>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: {} },
        { provide: OrganizationsService, useValue: {} },
      ],
    })
      .overrideGuard(FeatureFlagsGuard)
      .useValue({})
      .overrideGuard(JwtAuthGuard)
      .useValue({})
      .overrideGuard(RolesGuard)
      .useValue({})
      .overrideGuard(MfaVerifiedGuard)
      .useValue({})
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('v1');
    document = buildOpenApiDocument(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('documents distinct ordinary, pending, and rejected login 403 responses', () => {
    const login = document.paths['/v1/auth/login'].post!;
    const response = login.responses['403'] as ResponseObject;
    const envelope = { $ref: '#/components/schemas/ErrorResponseDto' };
    const sessionFields = [{ required: ['accessToken'] }, { required: ['refreshToken'] }];

    expect(response.content?.['application/json'].schema).toEqual({
      oneOf: [
        {
          allOf: [
            envelope,
            {
              type: 'object',
              not: {
                anyOf: [
                  {
                    properties: {
                      errorCode: { enum: ['PRACTITIONER_NOT_APPROVED', 'PRACTITIONER_REJECTED'] },
                    },
                  },
                  { required: ['applicationToken'] },
                  { required: ['practitionerStatus'] },
                  { required: ['rejectionReason'] },
                ],
              },
            },
          ],
        },
        {
          allOf: [
            envelope,
            expect.objectContaining({
              required: ['applicationToken', 'practitionerStatus'],
              properties: expect.objectContaining({
                errorCode: { type: 'string', enum: ['PRACTITIONER_NOT_APPROVED'] },
                applicationToken: expect.objectContaining({ type: 'string' }),
                practitionerStatus: { type: 'string', enum: ['pending'] },
              }),
              not: { anyOf: [...sessionFields, { required: ['rejectionReason'] }] },
            }),
          ],
        },
        {
          allOf: [
            envelope,
            expect.objectContaining({
              required: ['applicationToken', 'practitionerStatus'],
              properties: expect.objectContaining({
                errorCode: { type: 'string', enum: ['PRACTITIONER_REJECTED'] },
                applicationToken: expect.objectContaining({ type: 'string' }),
                practitionerStatus: { type: 'string', enum: ['rejected'] },
                rejectionReason: expect.objectContaining({ type: 'string' }),
              }),
              not: { anyOf: sessionFields },
            }),
          ],
        },
      ],
    });
    expect((login.responses['200'] as ResponseObject).content?.['application/json'].schema).toEqual({
      $ref: '#/components/schemas/AuthResponseDto',
    });
  });

  it('requires application fields together on the top-level verification 200 response', () => {
    const response = document.paths['/v1/auth/verify-otp'].post!.responses['200'] as ResponseObject;
    const fields = {
      message: { type: 'string' },
      userId: { type: 'string' },
      roles: { type: 'array', items: { type: 'string' } },
    };

    expect(response.content?.['application/json'].schema).toEqual({
      oneOf: [
        {
          type: 'object',
          required: ['message', 'userId'],
          properties: { ...fields, organizationId: { type: 'string' } },
          additionalProperties: false,
        },
        {
          type: 'object',
          required: ['message', 'userId', 'applicationToken', 'practitionerStatus'],
          properties: {
            ...fields,
            applicationToken: expect.objectContaining({ type: 'string' }),
            practitionerStatus: expect.objectContaining({ type: 'string' }),
          },
          additionalProperties: false,
        },
      ],
    });
  });
});
