import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';

@Injectable()
export class MentalHealthRepository {
  constructor(private readonly prisma: PrismaService) {}

  // Placeholder for future mental-health data queries (ORM access only)
}
