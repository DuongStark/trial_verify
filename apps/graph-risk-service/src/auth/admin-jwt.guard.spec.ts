import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AdminJwtGuard } from './admin-jwt.guard.js';

const SECRET = 'test-jwt-secret';
const jwt = new JwtService({
  secret: SECRET,
  verifyOptions: { algorithms: ['HS256'] },
});

function createContext(authorization?: string): ExecutionContext {
  const request = { headers: { authorization } };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

async function errorCode(promise: Promise<unknown>) {
  const error = (await promise.catch((e: unknown) => e)) as
    UnauthorizedException | ForbiddenException;
  return { type: error.constructor, body: error.getResponse() };
}

describe('AdminJwtGuard', () => {
  const guard = new AdminJwtGuard(jwt);

  it('thiếu token → 401 AUTH_TOKEN_MISSING', async () => {
    const result = await errorCode(guard.canActivate(createContext()));

    expect(result.type).toBe(UnauthorizedException);
    expect(result.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });
  });

  it('token ký bằng secret khác → 401 AUTH_TOKEN_INVALID', async () => {
    const token = new JwtService({ secret: 'khac' }).sign({
      sub: 'u1',
      role: 'ADMIN',
    });

    const result = await errorCode(
      guard.canActivate(createContext(`Bearer ${token}`)),
    );

    expect(result.type).toBe(UnauthorizedException);
    expect(result.body).toMatchObject({ code: 'AUTH_TOKEN_INVALID' });
  });

  it('role USER → 403 NOT_ADMIN', async () => {
    const token = jwt.sign({ sub: 'u1', role: 'USER' });

    const result = await errorCode(
      guard.canActivate(createContext(`Bearer ${token}`)),
    );

    expect(result.type).toBe(ForbiddenException);
    expect(result.body).toMatchObject({ code: 'NOT_ADMIN' });
  });

  it('role ADMIN → cho qua', async () => {
    const token = jwt.sign({ sub: 'admin', role: 'ADMIN' });

    await expect(
      guard.canActivate(createContext(`Bearer ${token}`)),
    ).resolves.toBe(true);
  });
});
