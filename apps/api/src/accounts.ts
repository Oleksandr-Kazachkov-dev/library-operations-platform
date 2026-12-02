import { Body, CanActivate, ConflictException, Controller, ExecutionContext, HttpCode, Injectable, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiProperty, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Database } from './database';

const derive = promisify(scrypt);
const publicAccount = { id: true, name: true, email: true } satisfies Prisma.AccountSelect;

class LoginDto {
  @ApiProperty({ example: 'reader@example.test' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: 10, maxLength: 128 })
  @IsString()
  @Length(10, 128)
  password!: string;
}

class RegisterDto extends LoginDto {
  @ApiProperty({ example: 'Demo Reader' })
  @IsString()
  @Length(2, 80)
  @Matches(/\S/)
  name!: string;
}

@Injectable()
export class AccountGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const [scheme, token, extra] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token || extra) throw new UnauthorizedException();

    try {
      const { sub, exp } = await this.jwt.verifyAsync<{ sub: string; exp: number }>(token, { algorithms: ['HS256'] });
      if (typeof sub !== 'string' || typeof exp !== 'number') throw new UnauthorizedException();
      request.accountId = sub;
      request.sessionExpiresAt = exp * 1000;
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}

@ApiTags('Accounts')
@Controller('api/accounts')
export class AccountsController {
  constructor(private readonly database: Database, private readonly jwt: JwtService) {}

  @Post('register')
  async register(@Body() dto: RegisterDto) {
    const salt = randomBytes(16).toString('hex');
    const key = (await derive(dto.password, salt, 64)) as Buffer;
    try {
      const account = await this.database.account.create({
        data: {
          name: dto.name.trim(),
          email: dto.email.trim().toLowerCase(),
          passwordHash: `${salt}:${key.toString('hex')}`,
        },
        select: publicAccount,
      });
      return this.session(account);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email is already registered.');
      }
      throw error;
    }
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto) {
    const account = await this.database.account.findUnique({ where: { email: dto.email.trim().toLowerCase() } });
    const [salt, reference] = account?.passwordHash.split(':') ?? ['0'.repeat(32), '0'.repeat(128)];
    const key = (await derive(dto.password, salt, 64)) as Buffer;
    const valid = timingSafeEqual(key, Buffer.from(reference, 'hex'));
    if (!account || !valid) throw new UnauthorizedException('Invalid credentials.');
    return this.session({ id: account.id, name: account.name, email: account.email });
  }

  private session(account: { id: string; name: string; email: string }) {
    return { account, token: this.jwt.sign({ sub: account.id }) };
  }
}
