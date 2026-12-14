import bcrypt from 'bcryptjs';

const password = process.argv[2];
if (!password) {
  console.error('Usage: npm run hash -- "the password"');
  process.exit(1);
}
console.log(await bcrypt.hash(password, 12));
