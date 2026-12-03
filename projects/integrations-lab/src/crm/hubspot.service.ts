import { Injectable } from '@nestjs/common';
import { live } from '../shared/lab.guard';
import { providerJson, required } from '../shared/provider-request';

export type Contact = { id: string; name: string; email: string };
type HubSpotContact = { id: string; properties: { firstname?: string; lastname?: string; email?: string } };

@Injectable()
export class HubSpotService {
  async contacts(): Promise<Contact[]> {
    if (!live()) return [
      { id: '101', name: 'Riley Chen', email: 'riley@example.test' },
      { id: '102', name: 'Morgan James', email: 'morgan@example.test' },
    ];
    const result = await providerJson<{ results: HubSpotContact[] }>(
      'HubSpot', 'https://api.hubapi.com/crm/v3/objects/contacts?limit=25&properties=firstname,lastname,email',
      { headers: { Authorization: 'Bearer ' + required('HUBSPOT_ACCESS_TOKEN') } },
    );
    return result.results.map(({ id, properties }) => ({
      id, name: [properties.firstname, properties.lastname].filter(Boolean).join(' '), email: properties.email ?? '',
    }));
  }
}
