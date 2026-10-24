import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';

@Injectable()
export class PhrRepository {
  constructor(private readonly prisma: PrismaService) {}

  // Placeholder for future PHR & FHIR storage queries (ORM access only)
}
