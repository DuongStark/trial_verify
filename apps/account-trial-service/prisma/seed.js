import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// Dữ liệu seed tối thiểu để claim trial có campaign tham chiếu.
// upsert = chạy lại nhiều lần vẫn không lỗi trùng khóa.
const campaigns = [
  {
    campaignId: 'PREMIUM_7_DAYS',
    name: 'Premium 7 Days Trial',
    durationDays: 7,
    active: true,
  },
];

async function main() {
  for (const campaign of campaigns) {
    const saved = await prisma.trialCampaign.upsert({
      where: { campaignId: campaign.campaignId },
      update: {
        name: campaign.name,
        durationDays: campaign.durationDays,
        active: campaign.active,
      },
      create: campaign,
    });

    console.log(
      `[seed] campaign ${saved.campaignId}: ${saved.name} (${saved.durationDays} ngày, active=${saved.active})`,
    );
  }
  await seedAdmin();
}

// Một tài khoản ADMIN để xem hồ sơ ở S3. Đã có thì giữ nguyên (không đổi mật khẩu).
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL ?? 'admin@trial.local').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? 'Admin@123456';
  const admin = await prisma.account.upsert({
    where: { emailCanonical: email },
    update: { role: 'ADMIN', emailVerified: true },
    create: {
      emailNormalized: email,
      emailCanonical: email,
      emailDomainKey: email.split('@')[1] ?? '',
      emailVerified: true,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'ADMIN',
    },
  });
  console.log(`[seed] admin ${admin.emailNormalized}`);
}

main()
  .catch((error) => {
    console.error('[seed] thất bại:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
