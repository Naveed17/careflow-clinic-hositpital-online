/**
 * Demo data: one hospital, one clinic and one medical store, each with a main
 * branch and one user per role. Safe to run again (skips what exists).
 *
 *   npm run seed
 *
 * All demo users get the password in SEED_PASSWORD (default: carefellow123).
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { Business } from '../src/models/Business';
import { Branch } from '../src/models/Branch';
import { User } from '../src/models/User';
import { ROLES_BY_TYPE, type BusinessType, type Role } from '../src/lib/access';

const DEMOS: { slug: string; name: string; type: BusinessType; emailPrefix: string }[] = [
  { slug: 'demo-hospital', name: 'Demo Hospital', type: 'hospital', emailPrefix: 'hospital' },
  { slug: 'demo-clinic', name: 'Demo Clinic', type: 'clinic', emailPrefix: 'clinic' },
  { slug: 'demo-store', name: 'Demo Medical Store', type: 'medical_store', emailPrefix: 'store' },
];

const ROLE_NAME: Partial<Record<Role, string>> = {
  owner: 'Owner',
  manager: 'Manager',
  accountant: 'Accountant',
  doctor: 'Dr. Ahmed',
  nurse: 'Nurse Ayesha',
  receptionist: 'Reception',
  lab_tech: 'Lab Tech',
  pharmacist: 'Pharmacist',
  cashier: 'Cashier',
};

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set (see .env.example).');
  await mongoose.connect(uri);
  await Promise.all([Business.syncIndexes(), Branch.syncIndexes(), User.syncIndexes()]);

  const password = process.env.SEED_PASSWORD || 'carefellow123';
  const passwordHash = await bcrypt.hash(password, 10);

  for (const demo of DEMOS) {
    let business = await Business.findOne({ slug: demo.slug });
    if (!business) {
      business = await Business.create({
        name: demo.name,
        slug: demo.slug,
        type: demo.type,
        phone: '0300-0000000',
        address: 'Bhera, Punjab',
        subscription: { plan: 'trial' },
      });
      console.log(`+ business ${demo.slug}`);
    }
    let branch = await Branch.findOne({ businessId: business._id, isMain: true });
    if (!branch) {
      branch = await Branch.create({ businessId: business._id, name: 'Main Branch', isMain: true });
    }
    for (const role of ROLES_BY_TYPE[demo.type]) {
      const email = `${role.replace('_', '')}@${demo.emailPrefix}.demo`;
      if (await User.exists({ email })) continue;
      await User.create({
        businessId: business._id,
        branchId: branch._id,
        name: ROLE_NAME[role] ?? role,
        email,
        passwordHash,
        role,
      });
      console.log(`  + ${email}`);
    }
  }

  if (!(await User.exists({ role: 'super_admin' }))) {
    await User.create({ name: 'Codegater Admin', email: 'admin@carefellow.pk', passwordHash, role: 'super_admin' });
    console.log('+ admin@carefellow.pk (super admin)');
  }

  console.log(`\nDone. Password for all demo users: ${password}`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
