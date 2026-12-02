/**
 * Wipe a database and leave one hospital with one owner account.
 * Used to start testing / a client install from a clean slate.
 *
 *   npx tsx --env-file=.env scripts/reset.ts --confirm=<database-name>
 *
 * Options (env vars):
 *   OWNER_EMAIL     default owner@careflow.pk
 *   OWNER_PASSWORD  required
 *   OWNER_NAME      default Owner
 *   BUSINESS_NAME   default CareFlow Hospital
 *   BUSINESS_TYPE   hospital | clinic | medical_store (default hospital)
 *
 * --confirm must equal the database name in MONGODB_URI, so it can't run on the wrong DB by accident.
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { Business } from '../src/models/Business';
import { Branch } from '../src/models/Branch';
import { User } from '../src/models/User';
import { BUSINESS_TYPES, type BusinessType } from '../src/lib/access';

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set.');
  const password = process.env.OWNER_PASSWORD;
  if (!password || password.length < 8) throw new Error('Set OWNER_PASSWORD (8+ characters).');
  const type = (process.env.BUSINESS_TYPE || 'hospital') as BusinessType;
  if (!BUSINESS_TYPES.includes(type)) throw new Error(`BUSINESS_TYPE must be one of ${BUSINESS_TYPES.join(', ')}`);

  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const confirm = process.argv.find((a) => a.startsWith('--confirm='))?.split('=')[1];
  if (confirm !== db.databaseName) {
    throw new Error(`Refusing: pass --confirm=${db.databaseName} to wipe this database.`);
  }

  for (const c of await db.listCollections().toArray()) {
    if (c.name.startsWith('system.')) continue;
    const { deletedCount } = await db.collection(c.name).deleteMany({});
    if (deletedCount) console.log(`- ${c.name}: ${deletedCount}`);
  }
  await Promise.all([Business.syncIndexes(), Branch.syncIndexes(), User.syncIndexes()]);

  const name = process.env.BUSINESS_NAME || 'CareFlow Hospital';
  const business = await Business.create({
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    type,
    subscription: { plan: 'trial' },
  });
  const branch = await Branch.create({ businessId: business._id, name: 'Main Branch', isMain: true });
  const email = (process.env.OWNER_EMAIL || 'owner@careflow.pk').toLowerCase();
  await User.create({
    businessId: business._id,
    branchId: branch._id,
    name: process.env.OWNER_NAME || 'Owner',
    email,
    passwordHash: await bcrypt.hash(password, 10),
    role: 'owner',
  });

  console.log(`\n${db.databaseName} reset. ${name} (${type}) with owner ${email}.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await mongoose.disconnect();
  process.exit(1);
});
