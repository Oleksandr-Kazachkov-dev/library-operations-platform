import { Body, Controller, Get, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { ServerResponse } from 'node:http';
import { AccountGuard, AccountRequest } from '../accounts/account.guard';
import { AskDto } from './dto/ask.dto';
import { KnowledgeService } from './knowledge.service';
import { Upload } from './knowledge.types';

@ApiTags('Knowledge')
@Controller('api/knowledge')
export class KnowledgeController {
  constructor(private readonly service: KnowledgeService) {}

  @Get('status')
  status() {
    return { enabled: this.service.enabled() };
  }

  @Get('documents')
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  list(@Req() req: AccountRequest) {
    return this.service.list(req.accountId);
  }

  @Post('documents')
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 6 * 1024 * 1024, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  upload(@Req() req: AccountRequest, @UploadedFile() file?: Upload) {
    return this.service.upload(req.accountId, file);
  }

  @Post('answers')
  @ApiBearerAuth()
  @UseGuards(AccountGuard)
  async answer(@Req() req: AccountRequest, @Body() dto: AskDto, @Res() res: ServerResponse) {
    this.service.requireEnabled();
    const abort = new AbortController();
    const close = () => abort.abort();
    res.once('close', close);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no',
    });
    const send = (event: string, value: unknown) => res.write('event: ' + event + '\ndata: ' + JSON.stringify(value) + '\n\n');
    const keepAlive = setInterval(() => res.write(': keep-alive\n\n'), 12000);
    try {
      const result = await this.service.ask(req.accountId, dto.question.trim(), abort.signal);
      if (abort.signal.aborted) return;
      send('sources', { citations: result.citations, related: result.related, grounded: result.grounded });
      const characters = Array.from(result.answer);
      for (let offset = 0; offset < characters.length; offset += 80) {
        send('delta', characters.slice(offset, offset + 80).join(''));
      }
      send('done', null);
    } catch (error) {
      if (!abort.signal.aborted) send('error', { message: error instanceof Error ? error.message : 'Answer failed.' });
    } finally {
      clearInterval(keepAlive);
      res.removeListener('close', close);
      if (!res.destroyed) res.end();
    }
  }
}
