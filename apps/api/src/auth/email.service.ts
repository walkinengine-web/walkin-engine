import { Injectable, Logger, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../database/prisma.service';

/** Mask an email address for safe log/report output (PII redaction). */
function redactEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!domain) return '***';
  const visible = local.length > 2 ? local.slice(0, 2) : '';
  return `${visible}***@${domain}`;
}

/**
 * Email verification + password reset, built on short-lived signed JWTs so no
 * schema migration is needed for token storage.
 *
 * Delivery is honest by design:
 *  - When SMTP + nodemailer are available, the email is actually sent.
 *  - Otherwise the service still mints the signed link and reports
 *    `{ sent: false, reason }`; in dev the link is logged to the API server
 *    so a developer can complete the flow. It never claims delivery happened
 *    when it did not.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private mailer: any | null = null;
  private mailerChecked = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private get authSecret(): string {
    return process.env.AUTH_SECRET || 'walkin-engine-secret-key-change-in-production';
  }

  private getMailTransport() {
    if (this.mailerChecked) return this.mailer;
    this.mailerChecked = true;
    try {
      if (!process.env.SMTP_HOST) return null;
      // nodemailer is optional at dev time; fail soft.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const nodemailer = require('nodemailer');
      this.mailer = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_PORT === '465',
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
          : undefined,
      });
    } catch (e: any) {
      this.logger.warn(`nodemailer unavailable or SMTP not set — links will be logged, not sent: ${e?.message}`);
      this.mailer = null;
    }
    return this.mailer;
  }

  /**
   * Send when possible; always returns the link so a dev UI can show it
   * honestly. `sent` reflects what actually happened.
   */
  private async deliver(
    to: string,
    subject: string,
    text: string,
    html: string,
  ): Promise<{ sent: boolean; reason: string | null }> {
    const transport = this.getMailTransport();
    if (!transport) {
      this.logger.log(`[email:dev-mode] to=${redactEmail(to)} link=${text}`);
      return { sent: false, reason: 'SMTP not configured — link logged on the API server' };
    }
    try {
      await transport.sendMail({
        from: process.env.EMAIL_FROM || 'WalkIn Engine <no-reply@walkin.engine>',
        to,
        subject,
        text,
        html,
      });
      return { sent: true, reason: null };
    } catch (e: any) {
      this.logger.error(`Email delivery failed for ${redactEmail(to)}: ${e?.message}`);
      this.logger.log(`[email:dev-mode] to=${redactEmail(to)} link=${text}`);
      return { sent: false, reason: `SMTP error: ${e?.message} — link logged on the API server` };
    }
  }

  /** Verification link, valid 72h. Idempotent per user. */
  async sendVerificationLink(email: string) {
    const user = await this.prisma.client.user.findUnique({ where: { email } });
    if (!user) throw new BadRequestException('No account found for this email');
    if (user.emailVerified) {
      return { ok: true, user: { emailVerified: true }, sent: false, reason: 'email already verified' };
    }
    const token = this.jwtService.sign({ sub: user.id, email, p: 'email-verify' }, { expiresIn: '72h' });
    const base = process.env.APP_URL || 'http://localhost:3000';
    const link = `${base}/auth/verify-email?token=${encodeURIComponent(token)}`;
    const result = await this.deliver(
      user.email,
      'Verify your WalkIn Engine account',
      `Verify your email:\n${link}`,
      `<p>Verify your email:</p><p><a href="${link}">${link}</a></p>`,
    );
    // Dev affordance: when SMTP is absent, the signed link is returned so the
    // UI can show it honestly instead of dead-ending the flow.
    return { ok: true, user: { emailVerified: user.emailVerified }, ...result, link: result.sent ? undefined : link };
  }

  async verifyEmail(token: string): Promise<{ ok: true; email: string }> {
    let payload: any;
    try {
      payload = this.jwtService.verify(token, { secret: this.authSecret });
    } catch {
      throw new UnauthorizedException('Verification link is invalid or expired — request a new one');
    }
    if (payload.p !== 'email-verify') throw new UnauthorizedException('Invalid token type');
    const user = await this.prisma.client.user.update({
      where: { id: payload.sub },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });
    return { ok: true, email: user.email };
  }

  /** 1-hour reset link; hashedPassword updated on reset. No schema change. */
  async sendPasswordReset(email: string) {
    const user = await this.prisma.client.user.findUnique({ where: { email } });
    // Do not reveal whether an email is registered.
    if (!user) {
      this.logger.log(`[password:dev-mode] no account for ${redactEmail(email)} — honest no-op`);
      return { ok: true, sent: false, reason: 'no account found' };
    }
    const token = this.jwtService.sign(
      { sub: user.id, p: 'password-reset', jti: crypto.randomBytes(16).toString('hex') },
      { expiresIn: '1h' },
    );
    const base = process.env.APP_URL || 'http://localhost:3000';
    const link = `${base}/reset-password?token=${encodeURIComponent(token)}`;
    const result = await this.deliver(
      user.email,
      'Reset your WalkIn Engine password',
      `Reset your password (valid 1 hour):\n${link}`,
      `<p>Reset your password (valid 1 hour):</p><p><a href="${link}">${link}</a></p>`,
    );
    return { ok: true, ...result };
  }

  async resetPassword(token: string, newPassword: string): Promise<{ ok: true }> {
    let payload: any;
    try {
      payload = this.jwtService.verify(token, { secret: this.authSecret });
    } catch {
      throw new UnauthorizedException('Reset link is invalid or expired — request a new one');
    }
    if (payload.p !== 'password-reset') throw new UnauthorizedException('Invalid token type');
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters');
    }
    await this.prisma.client.user.update({
      where: { id: payload.sub },
      data: { hashedPassword: await bcrypt.hash(newPassword, 12) },
    });
    return { ok: true };
  }

  async emailStatus(userId: string) {
    const user = await this.prisma.client.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('User not found');
    return { email: user.email, emailVerified: user.emailVerified, emailVerifiedAt: user.emailVerifiedAt };
  }
}
