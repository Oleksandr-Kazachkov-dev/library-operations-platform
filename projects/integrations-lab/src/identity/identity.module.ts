import { Module } from '@nestjs/common';
import { FirebaseService } from './firebase.service';
import { IdentityController } from './identity.controller';

@Module({ controllers: [IdentityController], providers: [FirebaseService] })
export class IdentityModule {}
