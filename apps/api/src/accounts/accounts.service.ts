import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { AccountsRepository } from './accounts.repository';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const derive = promisify(scrypt);

@Injectable()
export class AccountsService {
  constructor(private readonly repository: AccountsRepository, private readonly jwt: JwtService) {}

  async register(dto: RegisterDto) {
    const salt = randomBytes(16).toString('hex');
    const key = (await derive(dto.password, salt, 64)) as Buffer;
    try {
      const account = await this.repository.create({
        name: dto.name.trim(),
        email: dto.email.trim().toLowerCase(),
        passwordHash: `${salt}:${key.toString('hex')}`,
      });
      return this.session(account);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email is already registered.');
      }
      throw error;
    }
  }

  async login(dto: LoginDto) {
    const account = await this.repository.findByEmail(dto.email.trim().toLowerCase());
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
