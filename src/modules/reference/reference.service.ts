import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditOutcome } from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { UpdateCapabilitiesDto } from './dto/update-capabilities.dto';
import { UpdateCategoryStatusDto } from './dto/update-category-status.dto';

const CAPABILITY_FIELDS = [
  'canPrescribeMedicines',
  'canOrderLabTests',
  'canRecordDiagnoses',
  'canWriteClinicalNotes',
] as const;

@Injectable()
export class ReferenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listPractitionerCategories() {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitionerCategoryReference.findMany({
        where: { active: true },
        orderBy: { display: 'asc' },
        include: {
          qualifications: {
            where: { qualification: { active: true } },
            include: { qualification: true },
            orderBy: { qualificationCode: 'asc' },
          },
          specializations: {
            where: { specialization: { active: true } },
            include: { specialization: true },
            orderBy: { specializationCode: 'asc' },
          },
        },
      }),
    );
  }

  async listAllPractitionerCategories() {
    return this.prisma.withContext({ systemContext: true, isAdmin: true }, (tx) =>
      tx.practitionerCategoryReference.findMany({
        orderBy: [{ active: 'desc' }, { display: 'asc' }],
        include: {
          qualifications: {
            include: { qualification: true },
            orderBy: { qualificationCode: 'asc' },
          },
          specializations: {
            include: { specialization: true },
            orderBy: { specializationCode: 'asc' },
          },
        },
      }),
    );
  }

  async updateCategoryStatus(
    categoryCode: string,
    userId: string,
    dto: UpdateCategoryStatusDto,
    ipAddress?: string,
  ) {
    const reason = dto.reason?.trim();
    if (!reason) {
      throw new BadRequestException({
        errorCode: 'CAPABILITY_CHANGE_REQUIRED',
        message: 'A reason is required to change category availability.',
      });
    }

    return this.prisma.withContext({ systemContext: true, isAdmin: true }, async (tx) => {
      const current = await tx.practitionerCategoryReference.findUnique({
        where: { code: categoryCode },
      });
      if (!current) {
        throw new NotFoundException({
          errorCode: 'REFERENCE_NOT_FOUND',
          message: 'Practitioner category was not found.',
        });
      }

      const updated = await tx.practitionerCategoryReference.update({
        where: { code: categoryCode },
        data: { active: dto.active },
      });
      await this.auditService.logInTransaction(tx, {
        actorUserId: userId,
        actionCode: 'PRACTITIONER_CATEGORY_STATUS_UPDATED',
        resourceType: 'practitioner_categories',
        resourceId: categoryCode,
        outcome: AuditOutcome.success,
        ipAddress,
        metadata: {
          reason,
          before: { active: current.active },
          after: { active: updated.active },
        },
      });
      return updated;
    });
  }

  async listQualifications() {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.qualificationReference.findMany({
        where: { active: true },
        orderBy: { display: 'asc' },
      }),
    );
  }

  async listSpecializations() {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.specializationReference.findMany({
        where: { active: true },
        orderBy: { display: 'asc' },
      }),
    );
  }

  async updateCapabilities(
    categoryCode: string,
    userId: string,
    dto: UpdateCapabilitiesDto,
    ipAddress?: string,
  ) {
    const changes = Object.fromEntries(
      CAPABILITY_FIELDS.filter((field) => dto[field] !== undefined).map((field) => [
        field,
        dto[field],
      ]),
    );
    const reason = dto.reason?.trim();
    if (!reason || Object.keys(changes).length === 0) {
      throw new BadRequestException({
        errorCode: 'CAPABILITY_CHANGE_REQUIRED',
        message: 'A reason and at least one capability flag are required.',
      });
    }

    return this.prisma.withContext({ systemContext: true, isAdmin: true }, async (tx) => {
      const current = await tx.practitionerCategoryReference.findUnique({
        where: { code: categoryCode },
      });
      if (!current) {
        throw new NotFoundException({
          errorCode: 'REFERENCE_NOT_FOUND',
          message: 'Practitioner category was not found.',
        });
      }

      const updated = await tx.practitionerCategoryReference.update({
        where: { code: categoryCode },
        data: changes,
      });
      await this.auditService.logInTransaction(tx, {
        actorUserId: userId,
        actionCode: 'PRACTITIONER_CAPABILITIES_UPDATED',
        resourceType: 'practitioner_categories',
        resourceId: categoryCode,
        outcome: AuditOutcome.success,
        ipAddress,
        metadata: {
          reason,
          before: Object.fromEntries(CAPABILITY_FIELDS.map((field) => [field, current[field]])),
          after: Object.fromEntries(CAPABILITY_FIELDS.map((field) => [field, updated[field]])),
        },
      });
      return updated;
    });
  }

  async getFeeSchedule() {
    const setting = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.systemSetting.findUnique({ where: { key: 'fee_schedule' } }),
    );
    const val = (setting?.valueJson as Record<string, unknown> | null) ?? {};
    const dayStartHour =
      typeof val.dayStartHour === 'number' && val.dayStartHour >= 0 && val.dayStartHour <= 23
        ? val.dayStartHour
        : 8;
    const nightStartHour =
      typeof val.nightStartHour === 'number' && val.nightStartHour >= 0 && val.nightStartHour <= 23
        ? val.nightStartHour
        : 20;
    const timezone =
      typeof val.timezone === 'string' && val.timezone.trim() ? val.timezone.trim() : 'Asia/Karachi';
    return { dayStartHour, nightStartHour, timezone };
  }
}
