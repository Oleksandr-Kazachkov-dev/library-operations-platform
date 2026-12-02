import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

export type AccountRequest = { accountId: string; sessionExpiresAt: number };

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
