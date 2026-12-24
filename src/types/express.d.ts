export interface AuthUser {
  id: string;
  email: string;
  name: string;
  jti: string;
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      validatedQuery?: unknown;
    }
  }
}
