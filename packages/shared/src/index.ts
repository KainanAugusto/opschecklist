/**
 * @opsck/shared — fonte da verdade compartilhada entre front e back:
 * enums de domínio, constantes de RN, schemas Zod das formas JSONB (doc 04 §5)
 * e regras de negócio puras (doc 05 §9).
 */
export * from './enums';
export * from './constants';
export * from './schemas/item';
export * from './schemas/recurrence';
export * from './schemas/assignee';
export * from './schemas/sync';
export * from './schemas/public-run';
export * from './domain/item-result';
export * from './domain/conformity';
export * from './domain/pricing';
export * from './domain/billing';
