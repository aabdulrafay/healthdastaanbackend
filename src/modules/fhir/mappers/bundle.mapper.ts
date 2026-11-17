import { FhirBundle, FhirResourceBase } from '../types/fhir-r4.types';

export class BundleMapper {
  static createBundle(
    resources: FhirResourceBase[],
    type: FhirBundle['type'] = 'collection',
    id?: string,
  ): FhirBundle {
    return {
      resourceType: 'Bundle',
      id: id || undefined,
      type,
      total: resources.length,
      entry: resources.map((res) => ({
        fullUrl: res.id ? `urn:uuid:${res.id}` : undefined,
        resource: res,
      })),
    };
  }
}
