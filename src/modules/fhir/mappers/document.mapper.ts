import { DocumentStatus, DocumentType } from '@prisma/client';
import { FhirDocumentReference } from '../types/fhir-r4.types';

export interface InternalDocumentInput {
  id: string;
  patientId: string;
  organizationId: string;
  encounterId?: string | null;
  docType: DocumentType | string;
  status: DocumentStatus | string;
  fileKey: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  checksumSha256?: string | null;
  description?: string | null;
  title?: string | null;
  uploadedAt: Date;
}

export class DocumentReferenceMapper {
  static readonly LOINC_SYSTEM = 'http://loinc.org';

  static toFhir(doc: InternalDocumentInput, baseUrl?: string): FhirDocumentReference {
    let fhirStatus: FhirDocumentReference['status'] = 'current';
    if (doc.status === DocumentStatus.superseded) fhirStatus = 'superseded';
    else if (doc.status === DocumentStatus.entered_in_error) fhirStatus = 'entered-in-error';

    // Map Document Type
    const typeText = doc.docType
      .toString()
      .replace('_', ' ')
      .replace(/\b\w/g, (l) => l.toUpperCase());

    const fileUrl = baseUrl
      ? `${baseUrl}/v1/phr/documents/${doc.id}`
      : `urn:filekey:${doc.fileKey}`;

    const fhirResource: FhirDocumentReference = {
      resourceType: 'DocumentReference',
      id: doc.id,
      identifier: [
        {
          use: 'official',
          system: 'urn:ietf:rfc:3986',
          value: `urn:uuid:${doc.id}`,
        },
      ],
      status: fhirStatus,
      docStatus: fhirStatus === 'entered-in-error' ? 'entered-in-error' : 'final',
      type: {
        text: typeText,
      },
      subject: {
        reference: `Patient/${doc.patientId}`,
        type: 'Patient',
      },
      date: doc.uploadedAt.toISOString(),
      description: doc.description || doc.fileName,
      content: [
        {
          attachment: {
            contentType: doc.contentType,
            url: fileUrl,
            size: doc.sizeBytes,
            title: doc.title || doc.fileName,
            hash: doc.checksumSha256 || undefined,
            creation: doc.uploadedAt.toISOString(),
          },
        },
      ],
    };

    if (doc.encounterId) {
      fhirResource.context = {
        encounter: [
          {
            reference: `Encounter/${doc.encounterId}`,
            type: 'Encounter',
          },
        ],
      };
    }

    return fhirResource;
  }
}
