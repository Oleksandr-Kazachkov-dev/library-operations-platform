import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';

export const live = () => process.env.LAB_LIVE_MODE === 'true';
const digest = (value: string) => createHash('sha256').update(value).digest();

@Injectable()
export class LabGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (!live()) return true;
    const req = context.switchToHttp().getRequest<{ headers: { authorization?: string } }>();
    const key = process.env.LAB_OPERATOR_KEY ?? '';
    const auth = req.headers.authorization ?? '';
    if (key.length < 24 || !auth.startsWith('Bearer ') || !timingSafeEqual(digest(key), digest(auth.slice(7)))) {
      throw new UnauthorizedException('A valid operator key is required.');
    }
    return true;
  }
}
