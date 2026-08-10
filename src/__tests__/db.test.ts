import { prisma } from '../db/prisma';

describe('database connection', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('can create and read back a User', async () => {
    const user = await prisma.user.create({
      data: { email: 'db-test@example.com', passwordHash: 'x' },
    });
    const found = await prisma.user.findUnique({ where: { id: user.id } });
    expect(found?.email).toBe('db-test@example.com');
    await prisma.user.delete({ where: { id: user.id } });
  });
});
