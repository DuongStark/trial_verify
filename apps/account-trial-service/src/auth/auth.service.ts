import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { compare, hash } from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service.js';
import { BCRYPT_ROUNDS, JWT_EXPIRES_IN_SECONDS } from './auth.constants.js';
import { LoginDto } from './dto/login.dto.js';
import { canonicalEmail, isDisposableEmail } from './email-rules.js';
import { EmailVerificationService } from './email-verification.service.js';
import { RegisterDto } from './dto/register.dto.js';

export interface RegisterResult {
  userId: string;
  email: string;
  role: string;
  createdAt: Date;
}

export interface LoginResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  async register(dto: RegisterDto): Promise<RegisterResult> {
    if (isDisposableEmail(dto.email)) {
      throw new UnprocessableEntityException({
        code: 'DISPOSABLE_EMAIL_NOT_ALLOWED',
        message: 'Không chấp nhận email dùng một lần',
      });
    }

    // emailNormalized: email người dùng gõ (chữ thường), dùng để hiển thị và gửi thư.
    // emailCanonical: dạng chuẩn để kiểm tra trùng, gộp mọi biến thể của cùng hộp thư.
    const emailNormalized = dto.email.trim().toLowerCase();
    const emailCanonical = canonicalEmail(dto.email);
    const emailDomainKey = emailCanonical.split('@')[1] ?? '';

    const passwordHash = await hash(dto.password, BCRYPT_ROUNDS);

    try {
      const account = await this.prisma.account.create({
        data: {
          emailNormalized,
          emailCanonical,
          emailDomainKey,
          passwordHash,
        },
        select: {
          userId: true,
          emailNormalized: true,
          role: true,
          createdAt: true,
        },
      });

      this.logger.log(`Đã tạo tài khoản ${account.userId}`);

      // Gửi mail lỗi không làm hỏng việc đăng ký: tài khoản đã tạo xong,
      // người dùng bấm "gửi lại mã" là được. Lỗi vẫn được ghi log để biết.
      try {
        await this.emailVerification.issue(account.userId, account.emailNormalized);
      } catch (error) {
        this.logger.warn(
          `Chưa gửi được mã xác minh cho ${account.userId}: ${error instanceof Error ? error.message : 'lỗi không rõ'}`,
        );
      }

      return {
        userId: account.userId,
        email: account.emailNormalized,
        role: account.role,
        createdAt: account.createdAt,
      };
    } catch (error) {
      // unique constraint (email_canonical) là chốt chặn cuối:
      // hai request đăng ký cùng email có thể chạy song song.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'Email đã được đăng ký',
        });
      }

      throw error;
    }
  }

  async login(dto: LoginDto): Promise<LoginResult> {
    // Tìm theo dạng chuẩn: gõ biến thể nào của cùng hộp thư cũng đăng nhập được.
    const account = await this.prisma.account.findUnique({
      where: { emailCanonical: canonicalEmail(dto.email) },
      select: {
        userId: true,
        passwordHash: true,
        role: true,
      },
    });

    const passwordMatches = account
      ? await compare(dto.password, account.passwordHash)
      : false;

    // Cùng một thông báo cho "email không tồn tại" và "sai mật khẩu":
    // tránh để kẻ tấn công dò xem email nào đã đăng ký.
    if (!account || !passwordMatches) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Email hoặc mật khẩu không đúng',
      });
    }

    const accessToken = await this.jwtService.signAsync({
      sub: account.userId,
      role: account.role,
    });

    this.logger.log(`Đăng nhập thành công ${account.userId}`);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: JWT_EXPIRES_IN_SECONDS,
    };
  }
}
