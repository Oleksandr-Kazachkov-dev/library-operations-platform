import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { DatabaseModule } from '../database/database.module';
import { AccountGuard } from './account.guard';
import { AccountsController } from './accounts.controller';
import { AccountsRepository } from './accounts.repository';
import { AccountsService } from './accounts.service';

@Module({
  imports: [DatabaseModule, JwtModule.registerAsync({
    useFactory: () => {
      const secret = process.env.JWT_SECRET ?? '';
      if (Buffer.byteLength(secret) < 32) throw new Error('JWT_SECRET must be at least 32 bytes.');
      return { secret, signOptions: { expiresIn: '1h' } };
    },
  })],
  controllers: [AccountsController],
  providers: [AccountsRepository, AccountsService, AccountGuard],
  exports: [AccountGuard, JwtModule],
})
export class AccountsModule {}
