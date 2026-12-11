import { Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';

// Gửi thư qua SMTP. Khi demo, SMTP là Mailpit: thư không ra Internet,
// chỉ nằm trong hộp thư thử nghiệm xem tại http://127.0.0.1:8025.
@Injectable()
export class MailService {
  private readonly transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'mailpit',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: false,
    // Mọi lời gọi ra ngoài đều có timeout: Mailpit treo thì không kéo request treo theo.
    connectionTimeout: 3000,
    greetingTimeout: 3000,
    socketTimeout: 5000,
  });

  async send(to: string, subject: string, text: string): Promise<void> {
    await this.transporter.sendMail({
      from: process.env.MAIL_FROM ?? 'no-reply@trial.local',
      to,
      subject,
      text,
    });
  }
}
