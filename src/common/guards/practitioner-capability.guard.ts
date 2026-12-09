import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from 'src/database/prisma.service';
import {
  PRACTITIONER_CAPABILITY_KEY,
  PractitionerCapability,
} from 'src/common/decorators/require-capability.decorator';

@Injectable()
export class PractitionerCapabilityGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const capability = this.reflector.getAllAndOverride<PractitionerCapability>(
      PRACTITIONER_CAPABILITY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!capability) return true;

    const user = context.switchToHttp().getRequest().user as
      | { id?: string; isApplicationSession?: boolean }
      | undefined;
    if (!user?.id || user.isApplicationSession) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_CAPABILITY_REQUIRED',
        message: 'An approved practitioner with the required capability is required.',
      });
    }

    const practitioner = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitioner.findUnique({
        where: { userId: user.id },
        select: {
          verificationStatus: true,
          categoryReference: {
            select: {
              active: true,
              canPrescribeMedicines: true,
              canOrderLabTests: true,
              canRecordDiagnoses: true,
              canWriteClinicalNotes: true,
            },
          },
        },
      }),
    );
    const category = practitioner?.categoryReference;
    const hasCapability =
      capability === 'prescribe'
        ? category?.canPrescribeMedicines
        : capability === 'order_labs'
          ? category?.canOrderLabTests
          : capability === 'diagnose'
            ? category?.canRecordDiagnoses
            : category?.canWriteClinicalNotes;
    const permitted =
      practitioner?.verificationStatus === 'approved' &&
      category?.active === true &&
      hasCapability === true;
    if (!permitted) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_CAPABILITY_REQUIRED',
        message: 'An approved practitioner with the required capability is required.',
      });
    }
    return true;
  }
}
