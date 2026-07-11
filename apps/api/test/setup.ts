import { config } from 'dotenv';
import { resolve } from 'node:path';

// Carrega apps/api/.env para os testes de integração acharem o DATABASE_URL.
config({ path: resolve(__dirname, '../.env') });
