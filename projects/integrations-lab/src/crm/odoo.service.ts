import { Injectable } from '@nestjs/common';
import { live } from '../shared/lab.guard';
import { providerJson, required } from '../shared/provider-request';
import { Contact } from './hubspot.service';

@Injectable()
export class OdooService {
  async partners(): Promise<Contact[]> {
    if (!live()) return [
      { id: '201', name: 'Riley Chen', email: 'RILEY@example.test' },
      { id: '202', name: 'Taylor Park', email: 'taylor@example.test' },
    ];
    const endpoint = new URL('/json/2/res.partner/search_read', required('ODOO_BASE_URL'));
    const headers: Record<string, string> = {
      Authorization: 'Bearer ' + required('ODOO_API_KEY'),
      'Content-Type': 'application/json',
    };
    if (process.env.ODOO_DATABASE) headers['X-Odoo-Database'] = process.env.ODOO_DATABASE;
    const rows = await providerJson<{ id: number; name: string | false; email: string | false }[]>(
      'Odoo', endpoint, {
        method: 'POST', headers,
        body: JSON.stringify({ domain: [['email', '!=', false]], fields: ['id', 'name', 'email'], limit: 25, order: 'id' }),
      },
    );
    return rows.map(({ id, name, email }) => ({ id: String(id), name: name || '', email: email || '' }));
  }
}
