import process from 'node:process';
import { handleAccount } from '../../server/accounts.mjs';

export default function account(request) {
  return handleAccount(request, process.env);
}
