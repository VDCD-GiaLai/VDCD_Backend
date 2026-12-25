import { Raw } from 'typeorm';

// Email không phân biệt hoa thường
export const sameEmail = (email: string) =>
  Raw((column) => `LOWER(${column}) = :email`, { email: email.toLowerCase() });
