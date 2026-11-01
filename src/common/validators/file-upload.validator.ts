import { BadRequestException } from '@nestjs/common';

export interface FileValidationOptions {
  maxSizeBytes?: number;
  allowedMimeTypes?: string[];
  disallowSvg?: boolean;
}

export const DEFAULT_FILE_VALIDATION_OPTIONS: FileValidationOptions = {
  maxSizeBytes: 5 * 1024 * 1024, // 5 MB (ADR-BE-007)
  allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  disallowSvg: true,
};

/**
 * ADR-BE-007: Clinical File Upload Validation & Stored XSS Prevention
 * Validates file size, MIME whitelist, rejects SVG unconditionally,
 * and verifies binary magic bytes for PDF, JPEG, and PNG.
 */
export class FileUploadValidator {
  /**
   * Validate uploaded file metadata and binary magic bytes.
   */
  static validate(
    file: {
      originalname?: string;
      mimetype?: string;
      size?: number;
      buffer?: Buffer;
    },
    options: FileValidationOptions = DEFAULT_FILE_VALIDATION_OPTIONS,
  ): void {
    if (!file) {
      throw new BadRequestException('File is required for upload');
    }

    const {
      maxSizeBytes = 5 * 1024 * 1024,
      allowedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png'],
      disallowSvg = true,
    } = options;

    const originalName = (file.originalname || '').toLowerCase();
    const mimetype = (file.mimetype || '').toLowerCase();

    // 1. Strict SVG rejection (stored XSS prevention)
    if (disallowSvg && (mimetype.includes('svg') || originalName.endsWith('.svg'))) {
      throw new BadRequestException('SVG files are strictly prohibited due to XSS security risks');
    }

    // 2. File size enforcement
    if (file.size && file.size > maxSizeBytes) {
      throw new BadRequestException(
        `File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds maximum allowed limit of ${maxSizeBytes / (1024 * 1024)} MB`,
      );
    }

    // 3. MIME type whitelist
    if (!allowedMimeTypes.includes(mimetype)) {
      throw new BadRequestException(
        `Invalid file type '${mimetype}'. Allowed formats: ${allowedMimeTypes.join(', ')}`,
      );
    }

    // 4. Binary magic byte inspection
    if (file.buffer && file.buffer.length >= 4) {
      const isValidMagic = this.verifyMagicBytes(file.buffer, mimetype);
      if (!isValidMagic) {
        throw new BadRequestException(
          `File binary signature (magic bytes) does not match declared MIME type '${mimetype}'`,
        );
      }
    }
  }

  /**
   * Verify binary magic bytes signature
   */
  static verifyMagicBytes(buffer: Buffer, mimetype: string): boolean {
    if (buffer.length < 4) {
      return false;
    }

    // PDF: %PDF (0x25 0x50 0x44 0x46)
    if (mimetype === 'application/pdf') {
      return (
        buffer[0] === 0x25 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x44 &&
        buffer[3] === 0x46
      );
    }

    // JPEG: 0xFF 0xD8 0xFF
    if (mimetype === 'image/jpeg' || mimetype === 'image/jpg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }

    // PNG: 0x89 0x50 0x4E 0x47 (0x89 'P' 'N' 'G')
    if (mimetype === 'image/png') {
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    }

    return true;
  }
}

