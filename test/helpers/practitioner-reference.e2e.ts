import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { PrismaService } from '../../src/database/prisma.service';

/**
 * Synthetic, test-only practitioner reference rows.
 *
 * Production reference data stays unseeded until clinical review (see
 * docs/07-decisions/DECISIONS.md), so approval fails closed without it.
 * E2E suites that approve a practitioner create this isolated E2E category
 * instead of using the reviewed proposals. It grants no clinical capability.
 */
export const E2E_PRACTITIONER_REFERENCE = {
  categoryReferenceCode: 'e2e_test_practitioner',
  qualificationCodes: ['E2E_TEST_QUALIFICATION'],
  specializationCodes: ['e2e_test_specialization'],
};

export async function ensureE2EPractitionerReference(prisma: PrismaService): Promise<void> {
  const { categoryReferenceCode, qualificationCodes, specializationCodes } =
    E2E_PRACTITIONER_REFERENCE;
  await prisma.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
    await tx.practitionerCategoryReference.upsert({
      where: { code: categoryReferenceCode },
      update: { active: true },
      create: {
        code: categoryReferenceCode,
        display: 'E2E test practitioner (synthetic)',
        active: true,
      },
    });
    for (const code of qualificationCodes) {
      await tx.qualificationReference.upsert({
        where: { code },
        update: { active: true },
        create: { code, display: 'E2E test qualification (synthetic)', active: true },
      });
      await tx.practitionerCategoryQualification.upsert({
        where: {
          categoryCode_qualificationCode: {
            categoryCode: categoryReferenceCode,
            qualificationCode: code,
          },
        },
        update: {},
        create: { categoryCode: categoryReferenceCode, qualificationCode: code },
      });
    }
    for (const code of specializationCodes) {
      await tx.specializationReference.upsert({
        where: { code },
        update: { active: true },
        create: { code, display: 'E2E test specialization (synthetic)', active: true },
      });
      await tx.practitionerCategorySpecialization.upsert({
        where: {
          categoryCode_specializationCode: {
            categoryCode: categoryReferenceCode,
            specializationCode: code,
          },
        },
        update: {},
        create: { categoryCode: categoryReferenceCode, specializationCode: code },
      });
    }
  });
}

/** Records the manual PMDC public-register check that approval requires. */
export async function recordE2EPmdcCheck(
  app: INestApplication,
  adminToken: string,
  practitionerId: string,
): Promise<void> {
  const res = await request(app.getHttpServer())
    .post(`/v1/admin/practitioners/${practitionerId}/pmdc-register-check`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ checked: true, reason: 'Synthetic E2E manual PMDC register check' });
  if (res.status !== 200) {
    throw new Error(`PMDC register check failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
}
