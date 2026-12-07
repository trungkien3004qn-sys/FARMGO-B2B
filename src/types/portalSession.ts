export type PortalName = 'admin' | 'transport' | 'carrier';

export interface PortalSession {
  portal: PortalName;
  account: string;
  displayName: string;
  signedInAt: string;
}

export interface TransportRegistrationInput {
  displayName: string;
  account: string;
  password: string;
}
