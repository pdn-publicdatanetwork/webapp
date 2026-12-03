// Types dp-firebase-admin/auth - surface DataParl' : getAuth, verifyIdToken
// (toujours checkRevoked=false), generateSignInWithEmailLink, getUser,
// createUser et createCustomToken (connexion par clé d'accès).

export interface DecodedIdToken {
  email?: string;
  [champ: string]: unknown;
}

export interface ActionCodeSettings {
  url: string;
  handleCodeInApp?: boolean;
  dynamicLinkDomain?: string;
}

export interface UserRecord {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  [champ: string]: unknown;
}

export interface CreateUserRequest {
  uid: string;
  email: string;
  emailVerified?: boolean;
}

export interface Auth {
  verifyIdToken(jeton: string, checkRevoked?: boolean): Promise<DecodedIdToken>;
  generateSignInWithEmailLink(email: string, settings: ActionCodeSettings): Promise<string>;
  getUser(uid: string): Promise<UserRecord>;
  createUser(requete: CreateUserRequest): Promise<UserRecord>;
  createCustomToken(uid: string, claims?: Record<string, unknown>): Promise<string>;
}

export declare function getAuth(app: unknown): Auth;
