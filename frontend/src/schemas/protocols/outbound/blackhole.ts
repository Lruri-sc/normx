import { z } from 'zod';

export const BlackholeResponseTypeSchema = z.enum(['none', 'http', 'custom']);
