/**
 * Test tenant: Alghafoor Hospital (Bhera), with one login per staff member.
 * Safe to run again (skips what exists).
 *
 *   npx tsx --env-file=.env scripts/seed-alghafoor.ts
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { Business } from '../src/models/Business';
import { Branch } from '../src/models/Branch';
import { User } from '../src/models/User';
import type { Role } from '../src/lib/access';

const SLUG = 'alghafoor-hospital';
const DOMAIN = 'alghafoorhospital.pk';
const PASSWORD = process.env.ALGHAFOOR_PASSWORD || 'AlGhafoor@Bhera1';

const STAFF: { name: string; email: string; role: Role }[] = [
  { name: 'Azhar Ghafoor', email: `azhar@${DOMAIN}`, role: 'owner' },
  { name: 'Ali Hassan', email: `ali.hassan@${DOMAIN}`, role: 'accountant' },
  { name: 'Farwa', email: `farwa@${DOMAIN}`, role: 'receptionist' },
  { name: 'Mohsin Ghazi', email: `mohsin@${DOMAIN}`, role: 'lab_tech' },
  { name: 'Ghaza', email: `ghaza@${DOMAIN}`, role: 'radiology_tech' },
];

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set.');
  await mongoose.connect(uri);

  let business = await Business.findOne({ slug: SLUG });
  if (!business) {
    const end = new Date();
    end.setUTCDate(end.getUTCDate() + 90);
    business = await Business.create({
      name: 'Alghafoor Hospital',
      slug: SLUG,
      type: 'hospital',
      phone: '0300-0000000',
      address: 'Bhera, Punjab',
      subscription: { plan: 'trial', startDate: new Date(), endDate: end },
    });
    console.log(`+ business ${business.name} (${SLUG})`);
  } else console.log(`= business ${business.name} exists`);

  let branch = await Branch.findOne({ businessId: business._id, isMain: true });
  if (!branch) {
    branch = await Branch.create({ businessId: business._id, name: 'Main Branch', isMain: true });
    console.log('+ Main Branch');
  }

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  for (const s of STAFF) {
    const existing = await User.findOne({ email: s.email }).select('businessId').lean();
    if (existing) {
      console.log(`= ${s.email} exists${String(existing.businessId) !== String(business._id) ? ' (in ANOTHER business, not touched)' : ''}`);
      continue;
    }
    await User.create({ businessId: business._id, branchId: branch._id, name: s.name, email: s.email, passwordHash, role: s.role });
    console.log(`+ ${s.role.padEnd(15)} ${s.name.padEnd(14)} ${s.email}`);
  }
  console.log(`\nPassword for all: ${PASSWORD}`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
