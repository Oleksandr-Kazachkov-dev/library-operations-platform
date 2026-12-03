import { Injectable, UnauthorizedException } from '@nestjs/common';
import { App, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { live } from '../shared/lab.guard';
import { required } from '../shared/provider-request';

@Injectable()
export class FirebaseService {
  private app?: App;

  async verify(token: string) {
    if (!live()) return { verified: false, uid: 'demo-operator', provider: 'fixture' };
    const projectId = required('FIREBASE_PROJECT_ID');
    this.app ??= initializeApp({ projectId }, 'integrations-lab');
    try {
      const identity = await getAuth(this.app).verifyIdToken(token);
      return { verified: true, uid: identity.uid, provider: identity.firebase.sign_in_provider };
    } catch {
      throw new UnauthorizedException('Firebase could not verify the ID token.');
    }
  }
}
