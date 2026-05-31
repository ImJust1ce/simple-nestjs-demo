import { Injectable, Logger } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private mailerService: MailerService) {}

  async sendMail(to: string, subject: string, template: string, context: any): Promise<void> {
    try {
      await this.mailerService.sendMail({
        to,
        subject,
        template,
        context,
      });
      this.logger.log(`Email sent to ${to}`);
    } catch (error) {
      this.logger.error(`Failed to send email to ${to}`, error.stack);
      throw error;
    }
  }

  async sendWelcomeEmail(user: any): Promise<void> {
    await this.sendMail(
      user.email,
      'Welcome to our platform',
      './welcome',
      {
        name: `${user.firstName} ${user.lastName}`,
        url: 'https://example.com/login',
      },
    );
  }

  async sendPasswordResetEmail(user: any, token: string): Promise<void> {
    await this.sendMail(
      user.email,
      'Password Reset Request',
      './password-reset',
      {
        name: `${user.firstName} ${user.lastName}`,
        url: `https://example.com/reset-password?token=${token}`,
      },
    );
  }
}