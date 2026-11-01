import { BadRequestException } from '@nestjs/common';
import { FileUploadValidator } from './file-upload.validator';

describe('FileUploadValidator', () => {
  const validPdfBuffer = Buffer.from('%PDF-1.4 sample content');
  const validJpgBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const validPngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  it('should pass for valid PDF file and magic bytes', () => {
    expect(() =>
      FileUploadValidator.validate({
        originalname: 'prescription.pdf',
        mimetype: 'application/pdf',
        size: 1024 * 1024,
        buffer: validPdfBuffer,
      }),
    ).not.toThrow();
  });

  it('should pass for valid PNG file and magic bytes', () => {
    expect(() =>
      FileUploadValidator.validate({
        originalname: 'xray.png',
        mimetype: 'image/png',
        size: 2 * 1024 * 1024,
        buffer: validPngBuffer,
      }),
    ).not.toThrow();
  });

  it('should pass for valid JPEG file and magic bytes', () => {
    expect(() =>
      FileUploadValidator.validate({
        originalname: 'skin.jpg',
        mimetype: 'image/jpeg',
        size: 500 * 1024,
        buffer: validJpgBuffer,
      }),
    ).not.toThrow();
  });

  it('should reject SVG files unconditionally (stored XSS defense)', () => {
    expect(() =>
      FileUploadValidator.validate({
        originalname: 'vector.svg',
        mimetype: 'image/svg+xml',
        size: 1000,
        buffer: Buffer.from('<svg><script>alert(1)</script></svg>'),
      }),
    ).toThrow(BadRequestException);
  });

  it('should reject files exceeding 5MB size limit', () => {
    expect(() =>
      FileUploadValidator.validate({
        originalname: 'big.pdf',
        mimetype: 'application/pdf',
        size: 6 * 1024 * 1024,
        buffer: validPdfBuffer,
      }),
    ).toThrow(BadRequestException);
  });

  it('should reject files with spoofed extension and mismatched magic bytes', () => {
    expect(() =>
      FileUploadValidator.validate({
        originalname: 'exploit.pdf',
        mimetype: 'application/pdf',
        size: 1000,
        buffer: Buffer.from('MZ executable header fake'),
      }),
    ).toThrow(BadRequestException);
  });

  it('should reject disallowed MIME types', () => {
    expect(() =>
      FileUploadValidator.validate({
        originalname: 'malware.exe',
        mimetype: 'application/x-msdownload',
        size: 1000,
        buffer: Buffer.from('MZ test'),
      }),
    ).toThrow(BadRequestException);
  });
});

