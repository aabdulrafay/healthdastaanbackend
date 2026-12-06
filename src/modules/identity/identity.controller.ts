import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Req,
  HttpStatus,
  UseGuards,
  HttpCode,
  ParseUUIDPipe,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { Request } from 'express';
import { IdentityService } from './identity.service';
import {
  QueryReviewTasksDto,
  ResolveReviewTaskDto,
  MergePatientsDto,
  DetectDuplicatesDto,
  MoveRecordDto,
  MovableClinicalResourceType,
} from './dto';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { MfaVerifiedGuard } from 'src/common/guards/mfa-verified.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { envelope } from 'src/common/utils/envelope.util';

@ApiTags('Identity — M3 Master Patient Index')
@ApiBearerAuth('JWT')
@UseGuards(JwtAuthGuard, RolesGuard, MfaVerifiedGuard)
@Controller('identity')
export class IdentityController {
  constructor(private readonly identityService: IdentityService) {}

  private getClientIp(req: Request): string | undefined {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
    return req.ip;
  }

  // ===========================================================================
  // Review Tasks
  // ===========================================================================

  /**
   * GET /v1/identity/review-tasks
   * List identity review tasks with optional status and patient filters.
   */
  @Get('review-tasks')
  @Roles('super_admin', 'verification_admin', 'support_admin')
  @ApiOperation({
    summary: 'List identity review tasks',
    description:
      'Returns paginated identity review tasks. Filter by status (open, confirmed_same, confirmed_different, dismissed) and/or patientId.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Review task list retrieved' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Insufficient permissions' })
  async listReviewTasks(@Query() query: QueryReviewTasksDto, @Req() req: Request) {
    const result = await this.identityService.listReviewTasks(query);
    return envelope(result, req);
  }

  /**
   * GET /v1/identity/review-tasks/:id
   * Get a single review task with both patient profiles.
   */
  @Get('review-tasks/:id')
  @Roles('super_admin', 'verification_admin', 'support_admin')
  @ApiOperation({
    summary: 'Get identity review task detail',
    description:
      'Returns a single review task with full patient profiles and identifiers for both candidates.',
  })
  @ApiParam({ name: 'id', description: 'Review task UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Review task retrieved' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Review task not found' })
  async getReviewTaskById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: Request,
  ) {
    const task = await this.identityService.getReviewTaskById(id);
    return envelope(task, req);
  }

  /**
   * POST /v1/identity/review-tasks/:id/resolve
   * Resolve a review task as confirmed_same, confirmed_different, or dismissed.
   * Resolving as confirmed_same automatically triggers a patient merge.
   */
  @Post('review-tasks/:id/resolve')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'Resolve an identity review task',
    description:
      'Resolve as "confirmed_same" to trigger an automatic patient merge, or "confirmed_different" / "dismissed" to close without merge. Only super_admin and verification_admin may resolve.',
  })
  @ApiParam({ name: 'id', description: 'Review task UUID' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Task resolved successfully' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Review task not found' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Task already resolved' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Insufficient permissions' })
  async resolveReviewTask(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ResolveReviewTaskDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const result = await this.identityService.resolveReviewTask(
      id,
      dto,
      user.id,
      this.getClientIp(req),
    );
    return envelope(result, req);
  }

  // ===========================================================================
  // Duplicate Detection
  // ===========================================================================

  /**
   * POST /v1/identity/detect-duplicates
   * Manually trigger the duplicate detection engine. Admin-only.
   */
  @Post('detect-duplicates')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin')
  @ApiOperation({
    summary: 'Run duplicate patient detection',
    description:
      'Runs the deterministic duplicate detection engine across all active patients (or a single patient when patientId is specified). Creates identity_review_tasks for pairs scoring ≥50. Super Admin only.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Detection completed, tasks created' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Insufficient permissions' })
  async detectDuplicates(
    @Body() dto: DetectDuplicatesDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const result = await this.identityService.detectDuplicates(dto, user.id);
    return envelope(result, req);
  }

  // ===========================================================================
  // Manual Merge
  // ===========================================================================

  /**
   * POST /v1/identity/merge
   * Manually merge two patients. Super Admin only.
   */
  @Post('merge')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin')
  @ApiOperation({
    summary: 'Manually merge two patient records',
    description:
      'Merges the sourcePatient into the targetPatient. Reassigns all identifiers and clinical records. Writes an append-only merge history entry with full snapshot for undo support. Super Admin only.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Merge completed successfully' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Patient not found' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Cannot merge patient into themselves or merged patient',
  })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Dual active user accounts conflict' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Insufficient permissions' })
  async mergePatients(
    @Body() dto: MergePatientsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const result = await this.identityService.mergePatients(dto, user.id, this.getClientIp(req));
    return envelope(result, req);
  }

  // ===========================================================================
  // Merge History
  // ===========================================================================

  /**
   * GET /v1/identity/patients/:id/merge-history
   * Get merge history for a specific patient.
   */
  @Get('patients/:id/merge-history')
  @Roles('super_admin', 'verification_admin', 'support_admin', 'compliance_admin')
  @ApiOperation({
    summary: 'Get merge history for a patient',
    description:
      'Returns paginated append-only merge history entries for the given patient (as target or source of past merges).',
  })
  @ApiParam({ name: 'id', description: 'Patient UUID' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiResponse({ status: HttpStatus.OK, description: 'Merge history retrieved' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Patient not found' })
  async getMergeHistory(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Req() req: Request,
  ) {
    const result = await this.identityService.getMergeHistory(id, page, limit);
    return envelope(result, req);
  }

  // ===========================================================================
  // Undo Merge
  // ===========================================================================

  /**
   * POST /v1/identity/merge/:historyId/undo
   * Undo a patient merge: restores clinical records, identifiers, name, and user account.
   */
  @Post('merge/:historyId/undo')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin')
  @ApiOperation({
    summary: 'Undo a patient merge',
    description:
      'Reverses a previous patient merge using snapshot data: restores clinical records, reassigns identifiers, restores patient names and unlinks transferred accounts. Writes an immutable undo entry. Super Admin only.',
  })
  @ApiParam({ name: 'historyId', description: 'Merge history record UUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Undo completed, clinical records and identifiers reversed',
  })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Merge history record not found' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Not a merge action, no snapshot, or target subsequently merged',
  })
  @ApiResponse({ status: HttpStatus.CONFLICT, description: 'Merge has already been undone' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Insufficient permissions' })
  async undoMerge(
    @Param('historyId', new ParseUUIDPipe({ version: '4' })) historyId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const result = await this.identityService.undoMerge(historyId, user.id, this.getClientIp(req));
    return envelope(result, req);
  }

  // ===========================================================================
  // Move Mislinked Clinical Record (M3-AUD-004)
  // ===========================================================================

  /**
   * GET /v1/identity/patients/:id/records
   * Retrieve existing movable clinical records for a patient for selection during reassignment.
   */
  @Get('patients/:id/records')
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'Get movable clinical records for a patient',
    description:
      'Returns minimal non-sensitive summaries of existing clinical records owned by the patient for reassignment. Guarded by super_admin and verification_admin.',
  })
  @ApiParam({ name: 'id', description: 'Patient UUID' })
  @ApiQuery({
    name: 'resourceType',
    required: false,
    enum: MovableClinicalResourceType,
    description: 'Filter records by clinical resource type',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Clinical records retrieved' })
  @ApiResponse({ status: HttpStatus.NOT_FOUND, description: 'Patient not found' })
  @ApiResponse({ status: HttpStatus.BAD_REQUEST, description: 'Patient is merged' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Insufficient permissions' })
  async getPatientRecords(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Query('resourceType') resourceType: MovableClinicalResourceType | undefined,
    @Req() req: Request,
  ) {
    const result = await this.identityService.getPatientRecords(id, resourceType);
    return envelope(result, req);
  }

  /**
   * POST /v1/identity/move-record
   * Move an erroneously linked clinical record to another patient.
   */
  @Post('move-record')
  @HttpCode(HttpStatus.OK)
  @Roles('super_admin', 'verification_admin')
  @ApiOperation({
    summary: 'Move mislinked clinical record to another patient',
    description:
      'Reassigns an erroneously linked clinical record (encounter, observation, condition, etc.) from source patient to target patient. Cascades encounter children if moving an encounter. Records an append-only entry in patient_merge_history with action "move". Admin only.',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Clinical record moved successfully' })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Patient or clinical record not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Patient is merged or source equals target',
  })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'Insufficient permissions' })
  async moveRecord(
    @Body() dto: MoveRecordDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    const result = await this.identityService.moveRecord(dto, user.id, this.getClientIp(req));
    return envelope(result, req);
  }
}
