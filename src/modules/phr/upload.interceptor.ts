import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { FileUploadValidator } from 'src/common/validators/file-upload.validator';

/**
 * ADR-BE-007: Clinical File Upload Interceptor
 * Intercepts multipart file uploads to perform size checking, SVG rejection,
 * MIME verification, and binary magic byte sniffing before controller processing.
 */
@Injectable()
export class ClinicalFileUploadInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const file = req.file;
    const files = req.files;

    if (file) {
      FileUploadValidator.validate(file);
    } else if (Array.isArray(files)) {
      for (const f of files) {
        FileUploadValidator.validate(f);
      }
    } else if (files && typeof files === 'object') {
      for (const key of Object.keys(files)) {
        const fileList = files[key];
        if (Array.isArray(fileList)) {
          for (const f of fileList) {
            FileUploadValidator.validate(f);
          }
        }
      }
    }

    return next.handle();
  }
}

