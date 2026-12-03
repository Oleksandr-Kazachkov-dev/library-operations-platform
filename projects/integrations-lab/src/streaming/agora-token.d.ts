declare module 'agora-token' {
  export const RtcRole: { PUBLISHER: number; SUBSCRIBER: number };
  export const RtcTokenBuilder: {
    buildTokenWithUid(appId: string, certificate: string, channel: string, uid: number, role: number, tokenExpire: number, privilegeExpire: number): string;
  };
}
