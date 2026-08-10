import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const CATEGORIES = [
  'Fabrics & Textiles', 'Ladies & Ethnic Wear', "Men's Wear", 'Kids & Infant Wear',
  'Uniforms & Workwear', 'Winter, Sports & Outerwear', 'Innerwear, Hosiery & Accessories',
  'Trims, Notions & Job Work', 'Home & Specialty Textiles',
];

const VENDORS = [
  { name: 'Sundaram Knits Pvt. Ltd.', category: "Men's Wear", location: 'Tiruppur, Tamil Nadu', score: 91 },
  { name: 'Coimbatore Cotton Co.', category: 'Fabrics & Textiles', location: 'Coimbatore, Tamil Nadu', score: 78 },
  { name: 'Jaipur Ethnic Weaves', category: 'Ladies & Ethnic Wear', location: 'Jaipur, Rajasthan', score: 85 },
  { name: 'Little Steps Apparel', category: 'Kids & Infant Wear', location: 'Ludhiana, Punjab', score: 64 },
  { name: 'SafeWear Uniforms', category: 'Uniforms & Workwear', location: 'Delhi NCR', score: 73 },
  { name: 'Himalayan Outerwear Co.', category: 'Winter, Sports & Outerwear', location: 'Ludhiana, Punjab', score: 58 },
  { name: 'ComfortFit Hosiery', category: 'Innerwear, Hosiery & Accessories', location: 'Kolkata, West Bengal', score: 69 },
  { name: 'Precision Trims & Notions', category: 'Trims, Notions & Job Work', location: 'Surat, Gujarat', score: 88 },
  { name: 'Heritage Home Textiles', category: 'Home & Specialty Textiles', location: 'Panipat, Haryana', score: 94 },
];

async function main() {
  for (const [i, v] of VENDORS.entries()) {
    const owner = await prisma.user.create({
      data: { email: `seed-vendor-${i}@trustgrid-seed.example.com`, passwordHash: 'seed' },
    });
    await prisma.company.create({
      data: {
        ownerUserId: owner.id,
        isSeedListing: true,
        legalNameDraft: v.name,
        primaryCategory: v.category,
        location: v.location,
        trustScore: v.score,
        role: 'VENDOR',
        description: `${v.name} is a verified apparel & garments vendor in the ${v.category} category.`,
      },
    });
  }
  console.log(`Seeded ${VENDORS.length} vendors across ${CATEGORIES.length} categories.`);
}

main().finally(() => prisma.$disconnect());
