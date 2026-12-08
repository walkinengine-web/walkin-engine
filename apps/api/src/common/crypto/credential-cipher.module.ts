import { Global, Module } from '@nestjs/common';
import { CredentialCipher } from './credential-cipher.service';

/**
 * Global so every feature module can inject the credential cipher without
 * re-importing it. In production it refuses to boot without the key
 * (enforced inside CredentialCipher).
 */
@Global()
@Module({
  providers: [CredentialCipher],
  exports: [CredentialCipher],
})
export class CredentialCipherModule {}
