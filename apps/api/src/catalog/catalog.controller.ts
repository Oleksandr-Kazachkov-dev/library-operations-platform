import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CatalogService } from './catalog.service';
import { CatalogQueryDto } from './dto/catalog-query.dto';

@ApiTags('Catalog')
@Controller('api/books')
export class CatalogController {
  constructor(private readonly service: CatalogService) {}

  @Get()
  search(@Query() query: CatalogQueryDto) {
    return this.service.search(query);
  }
}
