import { Injectable } from '@nestjs/common';
import { Contact, HubSpotService } from './hubspot.service';
import { OdooService } from './odoo.service';

type Match = { email: string; hubspot?: Contact; odoo?: Contact };

@Injectable()
export class CrmService {
  constructor(private readonly hubspot: HubSpotService, private readonly odoo: OdooService) {}

  async reconcile() {
    const [contacts, partners] = await Promise.all([this.hubspot.contacts(), this.odoo.partners()]);
    const results = new Map<string, Match>();
    const collect = (source: 'hubspot' | 'odoo', rows: Contact[]) => {
      for (const row of rows) {
        const email = row.email.trim().toLowerCase();
        if (!email) continue;
        const match = results.get(email) ?? { email };
        match[source] ??= row;
        results.set(email, match);
      }
    };
    collect('hubspot', contacts);
    collect('odoo', partners);
    return [...results.values()].sort((a, b) => a.email.localeCompare(b.email));
  }
}
