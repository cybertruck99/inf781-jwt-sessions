import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { UsersService } from '../users/users.service';
import { RefreshToken } from './refresh-token.entity';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';

type TokenPair = {
  accessToken: string;
  refreshToken: string;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @InjectRepository(RefreshToken)
    private readonly tokens: Repository<RefreshToken>,
  ) {}

  async register(dto: RegisterDto, userAgent?: string): Promise<TokenPair> {
    const email = dto.email.trim().toLowerCase();

    if (await this.users.findByEmail(email)) {
      throw new ForbiddenException('El correo ya está registrado.');
    }

    const hash = await argon2.hash(dto.password);
    const user = await this.users.create(email, hash);

    return this.issueSession(user.id, user.email, userAgent);
  }

  async login(dto: LoginDto, userAgent?: string): Promise<TokenPair> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.users.findByEmail(email);

    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas.');
    }

    const validPassword = await argon2.verify(user.password, dto.password);

    if (!validPassword) {
      throw new UnauthorizedException('Credenciales inválidas.');
    }

    return this.issueSession(user.id, user.email, userAgent);
  }

  private async issueSession(
    userId: string,
    email: string,
    userAgent?: string,
  ): Promise<TokenPair> {
    const sessionId = randomUUID();
    const pair = await this.signTokens(userId, email, sessionId);

    await this.persist(sessionId, userId, pair.refreshToken, userAgent);

    return pair;
  }

  private async signTokens(
    sub: string,
    email: string,
    sessionId: string,
  ): Promise<TokenPair> {
    const accessOptions: JwtSignOptions = {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: (this.config.get<string>('JWT_ACCESS_EXPIRES') ??
        '15m') as JwtSignOptions['expiresIn'],
    };

    const refreshOptions: JwtSignOptions = {
      secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: (this.config.get<string>('JWT_REFRESH_EXPIRES') ??
        '7d') as JwtSignOptions['expiresIn'],
    };

    const payload = { sub, email, sessionId };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, accessOptions),
      this.jwt.signAsync(payload, refreshOptions),
    ]);

    return { accessToken, refreshToken };
  }

  private async persist(
    id: string,
    userId: string,
    token: string,
    userAgent?: string,
  ): Promise<void> {
    await this.tokens.save(
      this.tokens.create({
        id,
        userId,
        hashedToken: await argon2.hash(token),
        userAgent: userAgent ?? null,
        revoked: false,
        expiresAt: this.refreshExpiry(),
      }),
    );
  }

  private refreshExpiry(): Date {
    const expires = new Date();
    expires.setDate(expires.getDate() + 7);
    return expires;
  }

  async refreshTokens(
    userId: string,
    email: string,
    sessionId: string,
    presentedRefreshToken: string,
    userAgent?: string,
  ): Promise<TokenPair> {
    const session = await this.tokens.findOne({
      where: { id: sessionId },
    });

    if (!session || session.revoked || session.expiresAt < new Date()) {
      await this.revokeAll(userId);
      throw new ForbiddenException('Sesión inválida. Inicia sesión de nuevo.');
    }

    const matchesStoredHash = await argon2.verify(
      session.hashedToken,
      presentedRefreshToken,
    );

    if (!matchesStoredHash) {
      await this.revokeAll(userId);
      throw new ForbiddenException(
        'Reúso detectado. Se cerraron todas las sesiones.',
      );
    }

    const pair = await this.signTokens(userId, email, sessionId);

    session.hashedToken = await argon2.hash(pair.refreshToken);
    session.expiresAt = this.refreshExpiry();
    session.userAgent = userAgent ?? session.userAgent;

    await this.tokens.save(session);

    return pair;
  }

  async logout(sessionId: string): Promise<void> {
    await this.tokens.update({ id: sessionId }, { revoked: true });
  }

  async revokeAll(userId: string): Promise<void> {
    await this.tokens.update({ userId, revoked: false }, { revoked: true });
  }

  listSessions(userId: string) {
    return this.tokens.find({
      where: { userId, revoked: false },
      select: {
        id: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
      },
      order: { createdAt: 'DESC' },
    });
  }
}
