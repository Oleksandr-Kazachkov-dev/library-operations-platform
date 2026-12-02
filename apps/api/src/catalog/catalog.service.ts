import { Injectable } from '@nestjs/common';
import { CatalogRepository } from './catalog.repository';
import { CatalogQueryDto } from './dto/catalog-query.dto';

@Injectable()
export class CatalogService {
  constructor(private readonly repository: CatalogRepository) {}

  async search(query: CatalogQueryDto) {
    const pageSize = 12;
    const rows = await this.repository.findPage(query.q?.trim(), (query.page - 1) * pageSize, pageSize + 1);
    return { books: rows.slice(0, pageSize), page: query.page, hasMore: rows.length > pageSize };
  }
}
