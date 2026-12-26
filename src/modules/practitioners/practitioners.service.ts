import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ServiceUnavailableException,
  ConflictException,
  Logger,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { ApprovalStatus, Prisma, UserStatus } from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { FileUploadValidator } from 'src/common/validators/file-upload.validator';
import { getPkrFeePairErrors } from 'src/common/validators';
import {
  QueryDirectoryPractitionersDto,
  UpdatePractitionerProfileDto,
  CreateClinicDto,
} from './dto/practitioners.dto';
import {
  ResubmitPractitionerApplicationDto,
  UploadPractitionerCredentialDto,
} from './dto/practitioner-application.dto';

@Injectable()
export class PractitionersService {
  private readonly logger = new Logger(PractitionersService.name);
  private s3Client: S3Client | null = null;
  private readonly bucketName: string;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly configService?: ConfigService,
  ) {
    const storage = this.configService?.get('app.storage');
    this.bucketName = storage?.bucketName || process.env.S3_BUCKET_NAME || 'healthdastaan-docs';

    const isDummyTestStorage =
      process.env.NODE_ENV === 'test' &&
      (String(storage?.endpoint || '').includes('dummy-account') ||
        String(storage?.accessKeyId || '').startsWith('dummy_'));

    if (
      storage?.accessKeyId &&
      storage?.secretAccessKey &&
      storage?.endpoint &&
      !isDummyTestStorage
    ) {
      try {
        const rawEndpoint = storage.endpoint.startsWith('http')
          ? storage.endpoint
          : `https://${storage.endpoint}`;

        this.s3Client = new S3Client({
          region: storage.region || 'auto',
          endpoint: rawEndpoint,
          credentials: {
            accessKeyId: storage.accessKeyId,
            secretAccessKey: storage.secretAccessKey,
          },
          forcePathStyle: true,
        });
      } catch (err: any) {
        this.logger.warn(
          `Failed to initialize S3 storage client in PractitionersService: ${err?.message || err}`,
        );
      }
    }
  }

  async getMyProfile(user: AuthenticatedUser) {
    const practitioner = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitioner.findUnique({
        where: { userId: user.id },
        include: {
          roles: {
            include: {
              organization: {
                select: { id: true, name: true, status: true, isIndividual: true, city: true, address: true },
              },
              department: {
                select: { id: true, name: true, code: true },
              },
            },
          },
        },
      }),
    );

    if (!practitioner) {
      throw new NotFoundException('Practitioner profile not found for this user account');
    }
    if (practitioner.verificationStatus !== ApprovalStatus.approved) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: 'Practitioner profile is not approved',
      });
    }

    return this.safeProfile(practitioner);
  }

  async updateMyProfile(user: AuthenticatedUser, dto: UpdatePractitionerProfileDto) {
    const practitioner = await this.prisma.practitioner.findUnique({
      where: { userId: user.id },
    });
    if (!practitioner) {
      throw new NotFoundException('Practitioner profile not found for this user account');
    }

    return this.prisma.$transaction(async (tx) => {
      const isApproved =
        practitioner.verificationStatus === ApprovalStatus.approved || Boolean(practitioner.verifiedAt);
      if (isApproved) {
        const lockedField =
          dto.qualification !== undefined &&
          Boolean(practitioner.qualification?.trim()) &&
          dto.qualification.trim() !== practitioner.qualification?.trim()
            ? 'qualification'
            : dto.categoryReferenceCode !== undefined &&
                Boolean(practitioner.categoryReferenceCode?.trim()) &&
                dto.categoryReferenceCode.trim() !== practitioner.categoryReferenceCode?.trim()
              ? 'category'
              : dto.registrationAuthority !== undefined &&
                  Boolean(practitioner.registrationAuthority?.trim()) &&
                  dto.registrationAuthority.trim() !== practitioner.registrationAuthority?.trim()
                ? 'registration_authority'
                : dto.registrationNumber !== undefined &&
                    Boolean(practitioner.registrationNumber?.trim()) &&
                    dto.registrationNumber.trim().toUpperCase() !==
                      practitioner.registrationNumber?.trim().toUpperCase()
                  ? 'registration_number'
                  : null;
        if (lockedField) {
          throw new ConflictException({
            errorCode: 'FIELD_LOCKED',
            field: lockedField,
            message: 'Verified practitioner fields are locked. Submit a profile change request for review.',
          });
        }
      }

      if (dto.categoryReferenceCode !== undefined) {
        const cat = await tx.practitionerCategoryReference.findUnique({
          where: { code: dto.categoryReferenceCode },
        });
        if (!cat || !cat.active) {
          throw new BadRequestException({
            errorCode: 'PRACTITIONER_CATEGORY_INACTIVE',
            field: 'categoryReferenceCode',
            message: 'This category is not available yet. Please choose another category.',
          });
        }
      }

      const hasPractitionerUpdate =
        dto.bio !== undefined ||
        dto.qualification !== undefined ||
        dto.categoryReferenceCode !== undefined ||
        dto.registrationAuthority !== undefined ||
        dto.registrationNumber !== undefined;

      if (hasPractitionerUpdate) {
        await tx.practitioner.update({
          where: { id: practitioner.id },
          data: {
            ...(dto.bio !== undefined ? { bio: dto.bio.trim() } : {}),
            ...(dto.qualification !== undefined ? { qualification: dto.qualification.trim() } : {}),
            ...(dto.categoryReferenceCode !== undefined
              ? {
                  categoryReferenceCode: dto.categoryReferenceCode,
                  category: dto.categoryReferenceCode as any,
                }
              : {}),
            ...(dto.registrationAuthority !== undefined
              ? { registrationAuthority: dto.registrationAuthority.trim() }
              : {}),
            ...(dto.registrationNumber !== undefined
              ? { registrationNumber: dto.registrationNumber.trim().toUpperCase() }
              : {}),
          },
        });
      }

      const effectiveCategoryCode = dto.categoryReferenceCode ?? practitioner.categoryReferenceCode;
      if (effectiveCategoryCode && (dto.qualification !== undefined || dto.specialtyCode !== undefined)) {
        const categoryRef = await tx.practitionerCategoryReference.findUnique({
          where: { code: effectiveCategoryCode },
          include: {
            qualifications: { include: { qualification: true } },
            specializations: { include: { specialization: true } },
          },
        });
        if (categoryRef) {
          if (dto.qualification !== undefined) {
            const needle = dto.qualification.trim().toLowerCase();
            const matchedQual = categoryRef.qualifications.find(
              (q) =>
                q.qualificationCode.toLowerCase() === needle ||
                q.qualification.display.toLowerCase() === needle,
            );
            if (matchedQual) {
              await tx.practitionerQualification.upsert({
                where: {
                  practitionerId_qualificationCode: {
                    practitionerId: practitioner.id,
                    qualificationCode: matchedQual.qualificationCode,
                  },
                },
                update: {},
                create: {
                  practitionerId: practitioner.id,
                  qualificationCode: matchedQual.qualificationCode,
                },
              });
            }
          }
          if (dto.specialtyCode !== undefined) {
            const needle = dto.specialtyCode.trim().toLowerCase();
            const matchedSpec = categoryRef.specializations.find(
              (s) =>
                s.specializationCode.toLowerCase() === needle ||
                s.specialization.display.toLowerCase() === needle,
            );
            if (matchedSpec) {
              await tx.practitionerSpecialization.upsert({
                where: {
                  practitionerId_specializationCode: {
                    practitionerId: practitioner.id,
                    specializationCode: matchedSpec.specializationCode,
                  },
                },
                update: {},
                create: {
                  practitionerId: practitioner.id,
                  specializationCode: matchedSpec.specializationCode,
                },
              });
            }
          }
        }
      }

      const hasRoleUpdate =
        dto.languages !== undefined ||
        dto.serviceMode !== undefined ||
        dto.feeAmount !== undefined ||
        dto.feeNightAmount !== undefined ||
        dto.feeCurrency !== undefined ||
        dto.practiceAddress !== undefined ||
        dto.specialtyCode !== undefined;

      if (hasRoleUpdate) {
        const existingRole = await tx.practitionerRole.findFirst({
          where: { practitionerId: practitioner.id, isActive: true },
          orderBy: { createdAt: 'asc' },
        });

        if (existingRole) {
          const feeErrors = getPkrFeePairErrors(
            dto.feeAmount !== undefined
              ? dto.feeAmount
              : existingRole.feeAmount === null
                ? null
                : Number(existingRole.feeAmount),
            dto.feeNightAmount !== undefined
              ? dto.feeNightAmount
              : existingRole.feeNightAmount === null
                ? null
                : Number(existingRole.feeNightAmount),
            dto.feeCurrency !== undefined ? dto.feeCurrency : existingRole.feeCurrency,
          );
          if (feeErrors.length) {
            throw new BadRequestException({
              errorCode: 'FEE_INVALID',
              message: 'The day and night consultation fees must be valid PKR amounts.',
              errors: feeErrors,
            });
          }
          await tx.practitionerRole.update({
            where: { id: existingRole.id },
            data: {
              ...(dto.specialtyCode !== undefined ? { specialtyCode: dto.specialtyCode.trim() } : {}),
              ...(dto.languages !== undefined ? { languages: dto.languages } : {}),
              ...(dto.serviceMode !== undefined ? { serviceMode: dto.serviceMode } : {}),
              ...(dto.feeAmount !== undefined ? { feeAmount: dto.feeAmount } : {}),
              ...(dto.feeNightAmount !== undefined ? { feeNightAmount: dto.feeNightAmount } : {}),
              ...(dto.feeCurrency !== undefined ? { feeCurrency: dto.feeCurrency } : {}),
            },
          });
          if (dto.practiceAddress !== undefined) {
            await tx.organization.update({
              where: { id: existingRole.organizationId },
              data: { address: dto.practiceAddress },
            });
          }
        } else {
          const feeErrors = getPkrFeePairErrors(
            dto.feeAmount,
            dto.feeNightAmount,
            dto.feeCurrency ?? 'PKR',
          );
          if (feeErrors.length) {
            throw new BadRequestException({
              errorCode: 'FEE_INVALID',
              message: 'The day and night consultation fees must be valid PKR amounts.',
              errors: feeErrors,
            });
          }
          const orgMember = await tx.organizationMember.findFirst({
            where: { userId: user.id, status: 'active' },
            orderBy: { createdAt: 'asc' },
          });
          if (orgMember) {
            await tx.practitionerRole.create({
              data: {
                practitionerId: practitioner.id,
                organizationId: orgMember.organizationId,
                specialtyCode: dto.specialtyCode?.trim() || practitioner.category,
                languages: dto.languages ?? ['English', 'Urdu'],
                serviceMode: dto.serviceMode ?? 'both',
                feeAmount: dto.feeAmount ?? null,
                feeNightAmount: dto.feeNightAmount ?? null,
                feeCurrency: dto.feeCurrency ?? 'PKR',
              },
            });
            if (dto.practiceAddress !== undefined) {
              await tx.organization.update({
                where: { id: orgMember.organizationId },
                data: { address: dto.practiceAddress },
              });
            }
          }
        }
      }

      const updated = await tx.practitioner.findUniqueOrThrow({
        where: { id: practitioner.id },
        include: {
          roles: {
            include: {
              organization: {
                select: { id: true, name: true, status: true, isIndividual: true },
              },
            },
          },
        },
      });
      return this.safeProfile(updated);
    });
  }

  private safeProfile<T extends { nationalIdEncrypted?: string | null; nationalIdLookupHash?: string | null }>(
    practitioner: T,
  ) {
    const { nationalIdEncrypted: _encrypted, nationalIdLookupHash: _hash, ...profile } = practitioner;
    return profile;
  }

  private toPublicDirectoryItem(p: any) {
    const primaryRole = (p.roles || []).find((r: any) => r.isActive) || p.roles?.[0] || null;
    return {
      id: p.id,
      givenName: p.givenName,
      familyName: p.familyName,
      gender: p.gender,
      category: p.category,
      qualification: p.qualification,
      bio: p.bio,
      languages: primaryRole?.languages || [],
      serviceMode: primaryRole?.serviceMode || null,
      feeAmount:
        primaryRole?.feeAmount !== null && primaryRole?.feeAmount !== undefined
          ? Number(primaryRole.feeAmount)
          : null,
      feeNightAmount:
        primaryRole?.feeNightAmount !== null && primaryRole?.feeNightAmount !== undefined
          ? Number(primaryRole.feeNightAmount)
          : null,
      feeCurrency: primaryRole?.feeCurrency || 'PKR',
      organizations: (p.roles || [])
        .filter((r: any) => r.isActive && r.organization?.status === 'verified')
        .map((r: any) => ({
          id: r.organization.id,
          name: r.organization.name,
          city: r.organization.city,
        })),
    };
  }

  async listDirectory(query: QueryDirectoryPractitionersDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const roleFilter: Prisma.PractitionerRoleWhereInput = {
      isActive: true,
      ...(query.language ? { languages: { has: query.language } } : {}),
      ...(query.mode ? { serviceMode: query.mode } : {}),
    };

    const where: Prisma.PractitionerWhereInput = {
      verificationStatus: ApprovalStatus.approved,
      user: { status: UserStatus.active },
      AND: [
        {
          OR: [{ bio: { not: null } }, { qualification: { not: null } }],
        },
        ...(query.language || query.mode ? [{ roles: { some: roleFilter } }] : []),
      ],
      ...(query.category ? { category: query.category } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.practitioner.count({ where }),
      this.prisma.practitioner.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          givenName: true,
          familyName: true,
          gender: true,
          category: true,
          qualification: true,
          bio: true,
          roles: {
            where: { isActive: true },
            select: {
              id: true,
              languages: true,
              serviceMode: true,
              feeAmount: true,
              feeNightAmount: true,
              feeCurrency: true,
              isActive: true,
              organization: {
                select: { id: true, name: true, city: true, status: true },
              },
            },
          },
        },
      }),
    ]);

    return {
      items: items.map((p) => this.toPublicDirectoryItem(p)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getDirectoryById(id: string) {
    const p = await this.prisma.practitioner.findFirst({
      where: {
        id,
        verificationStatus: ApprovalStatus.approved,
        user: { status: UserStatus.active },
      },
      select: {
        id: true,
        givenName: true,
        familyName: true,
        gender: true,
        category: true,
        qualification: true,
        bio: true,
        roles: {
          where: { isActive: true },
          select: {
            id: true,
            languages: true,
            serviceMode: true,
            feeAmount: true,
            feeCurrency: true,
            isActive: true,
            organization: {
              select: { id: true, name: true, city: true, status: true },
            },
          },
        },
      },
    });

    if (!p) {
      throw new NotFoundException(`Practitioner '${id}' not found`);
    }

    return this.toPublicDirectoryItem(p);
  }

  // ============================================================================
  // Practitioner Application & Credential Upload (S2-05)
  // ============================================================================

  private sanitizeApplication(practitioner: any) {
    return {
      practitionerId: practitioner.id,
      userId: practitioner.userId,
      givenName: practitioner.givenName,
      familyName: practitioner.familyName,
      category: practitioner.category,
      categoryReferenceCode: practitioner.categoryReferenceCode ?? practitioner.category,
      requiresRegistrationNumber:
        practitioner.categoryReference?.requiresRegistrationNumber ??
        (practitioner.registrationAuthority?.toUpperCase() !== 'NONE'),
      credentialRequirements: Array.isArray(practitioner.categoryReference?.credentialRequirements)
        ? practitioner.categoryReference.credentialRequirements
        : [],
      registrationNumber:
        practitioner.registrationAuthority?.toUpperCase() === 'NONE'
          ? null
          : practitioner.registrationNumber,
      licensingAuthority: practitioner.licensingAuthority,
      qualification: practitioner.qualification,
      bio: practitioner.bio,
      verificationStatus: practitioner.verificationStatus,
      verifiedAt: practitioner.verifiedAt,
      rejectionReason: practitioner.rejectionReason,
      resubmittedAt: practitioner.resubmittedAt,
      credentials: Array.isArray(practitioner.credentials)
        ? practitioner.credentials.map((c: any) => ({
            id: c.id,
            docType: c.docType,
            fileName: c.fileName,
            contentType: c.contentType,
            sizeBytes: c.sizeBytes,
            status: c.status,
            reviewedAt: c.reviewedAt,
            rejectReason: c.rejectReason,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          }))
        : [],
    };
  }

  async getMyApplication(user: AuthenticatedUser) {
    const practitioner = await this.prisma.practitioner.findUnique({
      where: { userId: user.id },
      include: {
        categoryReference: true,
        credentials: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!practitioner) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Practitioner application not found for this user account',
      });
    }

    return this.sanitizeApplication(practitioner);
  }

  async uploadMyCredential(
    user: AuthenticatedUser,
    file: {
      originalname?: string;
      mimetype?: string;
      size?: number;
      buffer?: Buffer;
    },
    dto: UploadPractitionerCredentialDto,
    ipAddress?: string,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'A valid credential document file (PDF, JPEG, or PNG) is required',
      });
    }

    FileUploadValidator.validate(file);

    const practitioner = await this.prisma.practitioner.findUnique({
      where: { userId: user.id },
      select: { id: true, verificationStatus: true },
    });

    if (!practitioner) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Practitioner application not found for this user account',
      });
    }

    if (practitioner.verificationStatus === ApprovalStatus.approved) {
      throw new BadRequestException({
        errorCode: 'INVALID_STATUS_TRANSITION',
        message: 'Approved practitioners cannot upload new application credentials here.',
      });
    }

    const safeOriginalName = (file.originalname || 'credential.pdf').replace(
      /[^a-zA-Z0-9._-]/g,
      '_',
    );
    const fileKey = `practitioner-credentials/${practitioner.id}/${Date.now()}-${crypto.randomUUID()}`;
    const docType = dto.docType?.trim() || 'pmdc_license';

    if (this.s3Client) {
      try {
        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: this.bucketName,
            Key: fileKey,
            Body: file.buffer,
            ContentType: file.mimetype || 'application/octet-stream',
          }),
        );
      } catch (err: any) {
        this.logger.error(
          `Failed to upload practitioner credential to S3/R2: ${err?.message || err}`,
        );
        throw new ServiceUnavailableException({
          errorCode: 'SERVICE_UNAVAILABLE',
          message: 'Credential storage upload failed. Please try again later.',
        });
      }
    }

    const credential = await this.prisma.practitionerCredential.create({
      data: {
        practitionerId: practitioner.id,
        docType,
        fileKey,
        fileName: safeOriginalName,
        contentType: file.mimetype || 'application/octet-stream',
        sizeBytes: file.size || file.buffer.length,
        status: ApprovalStatus.pending,
      },
    });

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PRACTITIONER_CREDENTIAL_UPLOADED',
      resourceType: 'PractitionerCredential',
      resourceId: credential.id,
      ipAddress,
      metadata: {
        practitionerId: practitioner.id,
        docType: credential.docType,
        fileName: credential.fileName,
        contentType: credential.contentType,
        sizeBytes: credential.sizeBytes,
      },
    });

    return {
      id: credential.id,
      practitionerId: credential.practitionerId,
      docType: credential.docType,
      fileName: credential.fileName,
      contentType: credential.contentType,
      sizeBytes: credential.sizeBytes,
      status: credential.status,
      createdAt: credential.createdAt,
    };
  }

  async deleteMyCredential(
    user: AuthenticatedUser,
    credentialId: string,
    ipAddress?: string,
  ) {
    const practitioner = await this.prisma.practitioner.findUnique({
      where: { userId: user.id },
      select: { id: true, verificationStatus: true },
    });

    if (!practitioner) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Practitioner application not found for this user account',
      });
    }

    const credential = await this.prisma.practitionerCredential.findFirst({
      where: { id: credentialId, practitionerId: practitioner.id },
    });

    if (!credential) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Credential document not found',
      });
    }

    if (
      credential.status !== ApprovalStatus.pending ||
      practitioner.verificationStatus === ApprovalStatus.approved
    ) {
      throw new BadRequestException({
        errorCode: 'INVALID_STATUS_TRANSITION',
        message: 'Credentials can only be deleted while pending review.',
      });
    }

    if (this.s3Client && credential.fileKey) {
      try {
        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: this.bucketName,
            Key: credential.fileKey,
          }),
        );
      } catch (err: any) {
        this.logger.warn(
          `Failed to delete credential object '${credential.fileKey}' from storage: ${err?.message || err}`,
        );
      }
    }

    await this.prisma.practitionerCredential.delete({
      where: { id: credential.id },
    });

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PRACTITIONER_CREDENTIAL_DELETED',
      resourceType: 'PractitionerCredential',
      resourceId: credential.id,
      ipAddress,
      metadata: {
        practitionerId: practitioner.id,
        docType: credential.docType,
        fileName: credential.fileName,
      },
    });

    return {
      deleted: true,
      id: credential.id,
    };
  }

  async resubmitMyApplication(
    user: AuthenticatedUser,
    dto: ResubmitPractitionerApplicationDto,
    ipAddress?: string,
  ) {
    const practitioner = await this.prisma.practitioner.findUnique({
      where: { userId: user.id },
      include: {
        categoryReference: true,
        credentials: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!practitioner) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Practitioner application not found for this user account',
      });
    }

    if (practitioner.verificationStatus !== ApprovalStatus.rejected) {
      throw new BadRequestException({
        errorCode: 'INVALID_STATUS_TRANSITION',
        message: `Only rejected practitioner applications can be resubmitted (current status: '${practitioner.verificationStatus}').`,
      });
    }

    const pendingCredentials = (practitioner.credentials || []).filter(
      (c) => c.status === ApprovalStatus.pending,
    );
    if (pendingCredentials.length === 0) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message:
          'Please upload at least one pending credential document before resubmitting your application.',
      });
    }

    const nextRegNumber = dto.registrationNumber?.trim();
    if (
      nextRegNumber &&
      nextRegNumber.toLowerCase() !== practitioner.registrationNumber.toLowerCase()
    ) {
      const duplicate = await this.prisma.practitioner.findFirst({
        where: {
          id: { not: practitioner.id },
          registrationNumber: { equals: nextRegNumber, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException({
          errorCode: 'DUPLICATE_REGISTRATION_NUMBER',
          message: 'A practitioner with this registration number is already registered.',
        });
      }
    }

    const updated = await this.prisma.practitioner.update({
      where: { id: practitioner.id },
      data: {
        verificationStatus: ApprovalStatus.pending,
        rejectionReason: null,
        resubmittedAt: new Date(),
        ...(nextRegNumber ? { registrationNumber: nextRegNumber } : {}),
        ...(dto.licensingAuthority !== undefined
          ? { licensingAuthority: dto.licensingAuthority.trim() }
          : {}),
        ...(dto.qualification !== undefined ? { qualification: dto.qualification.trim() } : {}),
        ...(dto.bio !== undefined ? { bio: dto.bio.trim() } : {}),
      },
      include: {
        categoryReference: true,
        credentials: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PRACTITIONER_APPLICATION_RESUBMITTED',
      resourceType: 'Practitioner',
      resourceId: practitioner.id,
      ipAddress,
      metadata: {
        previousStatus: practitioner.verificationStatus,
        newStatus: ApprovalStatus.pending,
        pendingCredentialIds: pendingCredentials.map((c) => c.id),
      },
    });

    return this.sanitizeApplication(updated);
  }

  async listMyClinics(user: AuthenticatedUser) {
    const practitioner = await this.prisma.practitioner.findUnique({
      where: { userId: user.id },
      include: {
        roles: {
          where: { isActive: true },
          include: {
            organization: true,
            department: { select: { id: true, name: true, code: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!practitioner) {
      throw new NotFoundException('Practitioner profile not found');
    }
    if (practitioner.verificationStatus !== ApprovalStatus.approved) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: 'Only approved practitioners can manage clinics',
      });
    }
    return practitioner.roles.map((r) => ({
      roleId: r.id,
      organizationId: r.organizationId,
      name: r.organization.name,
      typeCode: r.organization.typeCode,
      status: r.organization.status,
      isIndividual: r.organization.isIndividual,
      city: r.organization.city,
      address: r.organization.address,
      department: r.department,
      specialtyCode: r.specialtyCode,
      feeAmount: r.feeAmount ? Number(r.feeAmount) : null,
      feeNightAmount: r.feeNightAmount ? Number(r.feeNightAmount) : null,
      feeCurrency: r.feeCurrency,
    }));
  }

  async createClinic(user: AuthenticatedUser, dto: CreateClinicDto, ipAddress?: string) {
    const practitioner = await this.prisma.practitioner.findUnique({
      where: { userId: user.id },
      include: {
        roles: { take: 1, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!practitioner) {
      throw new NotFoundException('Practitioner profile not found');
    }
    if (practitioner.verificationStatus !== ApprovalStatus.approved) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: 'Only approved practitioners can create a clinic',
      });
    }
    const name = dto.name?.trim();
    if (!name || name.length < 2) {
      throw new BadRequestException('Clinic name must be at least 2 characters');
    }

    const baseRole = practitioner.roles[0];
    const result = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name,
          typeCode: 'clinic',
          status: 'verified',
          isIndividual: true,
          city: dto.city?.trim() || 'Islamabad',
          address: dto.address?.trim() || null,
          contactEmail: user.email,
          contactPhone: dto.contactPhone?.trim() || null,
          country: 'PK',
        },
      });
      await tx.organizationMember.create({
        data: {
          userId: user.id,
          organizationId: org.id,
          staffRole: 'owner',
          status: 'active',
        },
      });
      const role = await tx.practitionerRole.create({
        data: {
          practitionerId: practitioner.id,
          organizationId: org.id,
          specialtyCode: practitioner.category || baseRole?.specialtyCode || 'general',
          languages: baseRole?.languages || ['en', 'ur'],
          serviceMode: baseRole?.serviceMode || 'both',
          feeAmount: baseRole?.feeAmount ?? null,
          feeNightAmount: baseRole?.feeNightAmount ?? null,
          feeCurrency: baseRole?.feeCurrency || 'PKR',
          isActive: true,
        },
      });
      return { org, role };
    });

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'CLINIC_CREATED',
      resourceType: 'organizations',
      resourceId: result.org.id,
      ipAddress,
      metadata: {
        practitionerId: practitioner.id,
        name: result.org.name,
        city: result.org.city,
      },
    });

    return {
      roleId: result.role.id,
      organizationId: result.org.id,
      name: result.org.name,
      typeCode: result.org.typeCode,
      status: result.org.status,
      isIndividual: result.org.isIndividual,
      city: result.org.city,
      address: result.org.address,
    };
  }
}
