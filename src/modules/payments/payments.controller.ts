import { Throttle } from '@nestjs/throttler';
import {
  Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query,
  RawBodyRequest, Req, Type, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiExtraModels, ApiHeader, ApiOperation, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser } from 'src/common/decorators/current-user.decorator';
import { Roles } from 'src/common/decorators/roles.decorator';
import { ErrorResponseDto, FeatureUnavailableResponseDto } from 'src/common/dto/api-response.dto';
import { JwtAuthGuard, MfaVerifiedGuard, RolesGuard } from 'src/common/guards';
import { envelope } from 'src/common/utils/envelope.util';
import { CheckoutDto, PaymentListQueryDto, PaymentStatusDto, PaymentSummaryDto, PaymentWebhookAckDto, TestPaymentResultDto } from './payments.dto';
import { PaymentsService } from './payments.service';

function paymentResponse(model: Type<unknown>, status = 200, paginated = false) {
  const data = { $ref: getSchemaPath(model) };
  return ApiResponse({
    status,
    schema: {
      type: 'object',
      required: ['success', 'data', 'requestId', ...(paginated ? ['meta'] : [])],
      properties: {
        success: { type: 'boolean' },
        requestId: { type: 'string' },
        data: paginated ? { type: 'array', items: data } : data,
        ...(paginated ? { meta: {
          type: 'object',
          properties: {
            page: { type: 'integer' }, limit: { type: 'integer' },
            total: { type: 'integer' }, totalPages: { type: 'integer' },
          },
        } } : {}),
      },
    },
  });
}

@ApiTags('Payments')
@ApiExtraModels(PaymentSummaryDto, PaymentStatusDto, PaymentWebhookAckDto)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Start checkout for an owned test-mode appointment hold' })
  @paymentResponse(PaymentSummaryDto, 201)
  @ApiResponse({ status: 409, type: ErrorResponseDto })
  @ApiResponse({ status: 503, type: FeatureUnavailableResponseDto })
  async checkout(@CurrentUser() user: AuthenticatedUser, @Body() dto: CheckoutDto, @Req() req: Request) {
    return envelope(await this.payments.checkout(user, dto.appointmentId, dto.idempotencyKey), req);
  }

  @Post(':id/test-result')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'TEST MODE — simulate a signed mock provider result' })
  @paymentResponse(PaymentSummaryDto)
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async testResult(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TestPaymentResultDto, @Req() req: Request) {
    return envelope(await this.payments.testResult(user, id, dto.outcome), req);
  }

  @Post('webhook/mock')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept a verified test-mode provider webhook (mock only)' })
  @ApiHeader({ name: 'X-Payment-Signature', required: true, description: 'HMAC-SHA256 hex digest of the exact request body' })
  @ApiBody({ schema: { type: 'object', required: ['reference', 'outcome'], properties: {
    reference: { type: 'string' }, outcome: { type: 'string', enum: ['success', 'failure', 'cancel'] },
  } } })
  @paymentResponse(PaymentWebhookAckDto)
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async webhook(@Req() req: RawBodyRequest<Request>,
    @Headers('x-payment-signature') signature?: string) {
    await this.payments.webhook('mock', req.rawBody, signature);
    return envelope({ received: true }, req);
  }

  @Get('appointments/:id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient', 'practitioner', 'org_staff')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Read only payment status for an owned or assigned appointment' })
  @paymentResponse(PaymentStatusDto)
  async appointmentStatus(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return envelope(await this.payments.appointmentStatus(user, id), req);
  }

  @Post('appointments/:id/paid-at-clinic')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('practitioner', 'org_staff')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Record payment at clinic for an assigned appointment' })
  @paymentResponse(PaymentStatusDto)
  async markAtClinic(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return envelope(await this.payments.markAtClinic(user, id), req);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('patient')
  @ApiBearerAuth('JWT')
  @ApiOperation({ summary: 'Read details of an own payment' })
  @paymentResponse(PaymentSummaryDto)
  async mine(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return envelope(await this.payments.mine(user, id), req);
  }
}

@ApiTags('Admin')
@ApiExtraModels(PaymentSummaryDto)
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, MfaVerifiedGuard)
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  @Roles('support_admin', 'compliance_admin', 'super_admin')
  @ApiOperation({ summary: 'List appointment payments for authorized administrators' })
  @paymentResponse(PaymentSummaryDto, 200, true)
  async list(@CurrentUser() user: AuthenticatedUser, @Query() query: PaymentListQueryDto, @Req() req: Request) {
    return envelope(await this.payments.adminList(user, query.page ?? 1, query.limit ?? 20), req);
  }
}
