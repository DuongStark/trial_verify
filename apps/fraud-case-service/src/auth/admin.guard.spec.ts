import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AdminGuard } from './admin.guard.js';

function createContext(authorization?: string) {
  const request: { headers: { authorization?: string }; user?: unknown } = {
    headers: { authorization },
  };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { request, context };
}

// Dùng JwtService thật để kiểm tra cả chữ ký.
const jwt = new JwtService({
  secret: 'test-secret',
  verifyOptions: { algorithms: ['HS256'] },
});

describe('AdminGuard', () => {
  it('401 khi thiếu token', async () => {
    const { context } = createContext();
    await expect(
      new AdminGuard(jwt).canActivate(context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('401 khi token ký bằng secret khác', async () => {
    const token = new JwtService({ secret: 'other' }).sign({
      sub: 'u1',
      role: 'ADMIN',
    });
    const { context } = createContext(`Bearer ${token}`);
    await expect(
      new AdminGuard(jwt).canActivate(context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('403 NOT_ADMIN khi role là USER', async () => {
    const token = jwt.sign({ sub: 'u1', role: 'USER' });
    const { context } = createContext(`Bearer ${token}`);
    const promise = new AdminGuard(jwt).canActivate(context);

    await expect(promise).rejects.toBeInstanceOf(ForbiddenException);
    await expect(promise).rejects.toMatchObject({
      response: { code: 'NOT_ADMIN' },
    });
  });

  it('cho qua và gắn user khi role là ADMIN', async () => {
    const token = jwt.sign({ sub: 'admin-1', role: 'ADMIN' });
    const { request, context } = createContext(`Bearer ${token}`);

    await expect(new AdminGuard(jwt).canActivate(context)).resolves.toBe(true);
    expect(request.user).toMatchObject({ sub: 'admin-1', role: 'ADMIN' });
  });
});
